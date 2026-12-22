// Latency-injection spike for cloudfs. NOT a filesystem: no network, no
// replication, no durability. It mounts a FUSE passthrough over a local
// directory and sleeps where a protocol would wait for a server, so real tools
// (git, npm, sqlite) can be timed against a protocol before it is built.
//
//	fuse       no waits: FUSE overhead only
//	roundtrip  every metadata change and every close of a written file waits
//	           for a replicated commit (PLAN.md revision 3)
//	workspace  one client owns the tree: changes go to an ordered log streamed
//	           in the background; only fsync waits, for the whole log before it
//
// With -cold, the first use of each file also pays for fetching it. With
// -prefetch, names come from an index sent at mount and the third open in a
// directory streams the rest of that directory.
package main

import (
	"context"
	"flag"
	"log"
	"math"
	"math/rand"
	"os"
	"os/signal"
	"path/filepath"
	"sync"
	"syscall"
	"time"

	"github.com/hanwen/go-fuse/v2/fs"
	"github.com/hanwen/go-fuse/v2/fuse"
)

// p50 and p99 in ms, from ../model: leader in the client's AZ. Assumptions.
var (
	commit = dist{1.7, 4.5}
	fetch  = dist{0.6, 2.0}
)

const (
	logRate   = 400e6 // bytes/s the background log can drain
	fetchRate = 800e6 // bytes/s for streaming cold data
	recordLen = 300   // bytes per metadata record
)

// pause blocks the thread. time.Sleep overshoots by up to 1 ms on an idle
// process, which is as long as the waits being simulated.
func pause(d time.Duration) {
	if d > 0 {
		ts := syscall.NsecToTimespec(int64(d))
		syscall.Nanosleep(&ts, nil)
	}
}

type dist struct{ p50, p99 float64 }

func (d dist) wait() {
	ms := d.p50 * math.Exp(rand.NormFloat64()*math.Log(d.p99/d.p50)/2.326)
	pause(time.Duration(ms * float64(time.Millisecond)))
}

var (
	trace    = flag.Bool("trace", false, "log every FUSE request")
	mode     = flag.String("mode", "fuse", "fuse | roundtrip | workspace")
	cold     = flag.Bool("cold", false, "first use of each file pays a fetch")
	prefetch = flag.Bool("prefetch", false, "with -cold: index at mount, stream directories")
	mu       sync.Mutex
	drained  time.Time // when everything logged so far will have been sent
	linkFree time.Time // when the fetch link is next idle
	seen     = map[string]bool{}
	dirs     = map[string]*dirState{}
)

type dirState struct {
	opens int
	ready time.Time
}

func use(link *time.Time, bytes, rate float64) time.Time {
	now := time.Now()
	if link.Before(now) {
		*link = now
	}
	*link = link.Add(time.Duration(bytes / rate * 1e9))
	return *link
}

// changed records one metadata change or some written bytes.
func changed(bytes int, metadata bool) {
	switch *mode {
	case "workspace":
		mu.Lock()
		use(&drained, float64(bytes+recordLen), logRate)
		mu.Unlock()
	case "roundtrip":
		if metadata {
			commit.wait()
		}
	}
}

// durable waits until everything so far is committed.
func durable() {
	if *mode == "fuse" {
		return
	}
	mu.Lock()
	d := time.Until(drained)
	mu.Unlock()
	if d > 0 {
		pause(d)
	}
	commit.wait()
}

func firstUse(key string) bool {
	mu.Lock()
	defer mu.Unlock()
	if seen[key] {
		return false
	}
	seen[key] = true
	return true
}

func coldOpen(path string) {
	if !*cold || !firstUse("o"+path) {
		return
	}
	var size int64
	if st, err := os.Stat(path); err == nil {
		size = st.Size()
	}
	if !*prefetch {
		fetch.wait()
		mu.Lock()
		t := use(&linkFree, float64(size), fetchRate)
		mu.Unlock()
		pause(time.Until(t))
		return
	}
	dir := filepath.Dir(path)
	mu.Lock()
	d := dirs[dir]
	if d == nil {
		d = &dirState{}
		dirs[dir] = d
	}
	d.opens++
	n := d.opens
	if n == 3 {
		var total int64
		ents, _ := os.ReadDir(dir)
		for _, e := range ents {
			if i, err := e.Info(); err == nil && i.Mode().IsRegular() && i.Size() < 1<<20 {
				total += i.Size()
			}
		}
		d.ready = use(&linkFree, float64(total), fetchRate).Add(time.Duration(fetch.p50 * 1e6))
	}
	ready := d.ready
	mu.Unlock()
	if n < 3 {
		fetch.wait()
	} else {
		pause(time.Until(ready))
	}
}

func coldName(path string) {
	if *cold && !*prefetch && firstUse("n"+path) {
		fetch.wait()
	}
}

type node struct{ fs.LoopbackNode }

func (n *node) path(name string) string {
	return filepath.Join(n.RootData.Path, n.Path(n.Root()), name)
}

func (n *node) Lookup(ctx context.Context, name string, out *fuse.EntryOut) (*fs.Inode, syscall.Errno) {
	if *mode == "roundtrip" {
		fetch.wait() // the kernel asks only when it has no cached entry
	}
	coldName(n.path(name))
	return n.LoopbackNode.Lookup(ctx, name, out)
}

func (n *node) OpendirHandle(ctx context.Context, flags uint32) (fs.FileHandle, uint32, syscall.Errno) {
	coldName(n.path("") + "/")
	h, ff, e := n.LoopbackNode.OpendirHandle(ctx, flags)
	return h, ff | fuse.FOPEN_CACHE_DIR | fuse.FOPEN_KEEP_CACHE, e
}

func (n *node) Mkdir(ctx context.Context, name string, m uint32, out *fuse.EntryOut) (*fs.Inode, syscall.Errno) {
	ch, e := n.LoopbackNode.Mkdir(ctx, name, m, out)
	changed(0, true)
	return ch, e
}

func (n *node) Unlink(ctx context.Context, name string) syscall.Errno {
	e := n.LoopbackNode.Unlink(ctx, name)
	changed(0, true)
	return e
}

func (n *node) Rmdir(ctx context.Context, name string) syscall.Errno {
	e := n.LoopbackNode.Rmdir(ctx, name)
	changed(0, true)
	return e
}

func (n *node) Rename(ctx context.Context, name string, p fs.InodeEmbedder, nn string, f uint32) syscall.Errno {
	e := n.LoopbackNode.Rename(ctx, name, p, nn, f)
	changed(0, true)
	return e
}

func (n *node) Link(ctx context.Context, t fs.InodeEmbedder, name string, out *fuse.EntryOut) (*fs.Inode, syscall.Errno) {
	ch, e := n.LoopbackNode.Link(ctx, t, name, out)
	changed(0, true)
	return ch, e
}

func (n *node) Symlink(ctx context.Context, target, name string, out *fuse.EntryOut) (*fs.Inode, syscall.Errno) {
	ch, e := n.LoopbackNode.Symlink(ctx, target, name, out)
	changed(0, true)
	return ch, e
}

func (n *node) Setattr(ctx context.Context, f fs.FileHandle, in *fuse.SetAttrIn, out *fuse.AttrOut) syscall.Errno {
	if h, ok := f.(*handle); ok {
		f = h.FileHandle
	}
	e := n.LoopbackNode.Setattr(ctx, f, in, out)
	changed(0, true)
	return e
}

func (n *node) Getattr(ctx context.Context, f fs.FileHandle, out *fuse.AttrOut) syscall.Errno {
	if h, ok := f.(*handle); ok {
		f = h.FileHandle
	}
	return n.LoopbackNode.Getattr(ctx, f, out)
}

func (n *node) Create(ctx context.Context, name string, flags, m uint32, out *fuse.EntryOut) (*fs.Inode, fs.FileHandle, uint32, syscall.Errno) {
	ch, h, ff, e := n.LoopbackNode.Create(ctx, name, flags, m, out)
	if e != 0 {
		return ch, h, ff, e
	}
	firstUse("o" + n.path(name))
	firstUse("n" + n.path(name))
	changed(0, true)
	return ch, &handle{FileHandle: h}, ff | fuse.FOPEN_KEEP_CACHE, 0
}

func (n *node) Open(ctx context.Context, flags uint32) (fs.FileHandle, uint32, syscall.Errno) {
	coldOpen(n.path(""))
	h, ff, e := n.LoopbackNode.Open(ctx, flags)
	if e != 0 {
		return h, ff, e
	}
	return &handle{FileHandle: h}, ff | fuse.FOPEN_KEEP_CACHE, 0
}

// handle passes everything through, noting writes.
type handle struct {
	fs.FileHandle
	mu    sync.Mutex
	dirty bool
}

func (h *handle) Read(ctx context.Context, b []byte, off int64) (fuse.ReadResult, syscall.Errno) {
	return h.FileHandle.(fs.FileReader).Read(ctx, b, off)
}

func (h *handle) Write(ctx context.Context, b []byte, off int64) (uint32, syscall.Errno) {
	h.mu.Lock()
	h.dirty = true
	h.mu.Unlock()
	changed(len(b), false)
	return h.FileHandle.(fs.FileWriter).Write(ctx, b, off)
}

func (h *handle) Lseek(ctx context.Context, off uint64, w uint32) (uint64, syscall.Errno) {
	return h.FileHandle.(fs.FileLseeker).Lseek(ctx, off, w)
}

func (h *handle) Flush(ctx context.Context) syscall.Errno {
	h.mu.Lock()
	d := h.dirty
	h.dirty = false
	h.mu.Unlock()
	if d && *mode == "roundtrip" {
		commit.wait()
	}
	return h.FileHandle.(fs.FileFlusher).Flush(ctx)
}

func (h *handle) Fsync(ctx context.Context, flags uint32) syscall.Errno {
	durable()
	return 0
}

func (h *handle) Release(ctx context.Context) syscall.Errno {
	return h.FileHandle.(fs.FileReleaser).Release(ctx)
}

func (h *handle) Getlk(ctx context.Context, o uint64, l *fuse.FileLock, f uint32, out *fuse.FileLock) syscall.Errno {
	return h.FileHandle.(fs.FileGetlker).Getlk(ctx, o, l, f, out)
}

func (h *handle) Setlk(ctx context.Context, o uint64, l *fuse.FileLock, f uint32) syscall.Errno {
	return h.FileHandle.(fs.FileSetlker).Setlk(ctx, o, l, f)
}

func (h *handle) Setlkw(ctx context.Context, o uint64, l *fuse.FileLock, f uint32) syscall.Errno {
	return h.FileHandle.(fs.FileSetlkwer).Setlkw(ctx, o, l, f)
}

func main() {
	flag.Parse()
	if flag.NArg() != 2 {
		log.Fatal("usage: spike [flags] BACKING MOUNTPOINT")
	}
	var st syscall.Stat_t
	if err := syscall.Stat(flag.Arg(0), &st); err != nil {
		log.Fatal(err)
	}
	root := &fs.LoopbackRoot{Path: flag.Arg(0), Dev: uint64(st.Dev)}
	root.NewNode = func(r *fs.LoopbackRoot, _ *fs.Inode, _ string, _ *syscall.Stat_t) fs.InodeEmbedder {
		return &node{fs.LoopbackNode{RootData: r}}
	}
	root.RootNode = &node{fs.LoopbackNode{RootData: root}}
	ttl := time.Hour // one client holds a lease on the tree
	srv, err := fs.Mount(flag.Arg(1), root.RootNode, &fs.Options{
		AttrTimeout: &ttl, EntryTimeout: &ttl, NegativeTimeout: &ttl,
		MountOptions: fuse.MountOptions{
			Debug: *trace, DirectMount: true, FsName: "spike", Name: "spike",
			MaxWrite: 1 << 20, MaxReadAhead: 1 << 20, MaxBackground: 64,
			IgnoreSecurityLabels: true, DisableXAttrs: true,
		},
	})
	if err != nil {
		log.Fatal(err)
	}
	c := make(chan os.Signal, 1)
	signal.Notify(c, syscall.SIGINT, syscall.SIGTERM)
	go func() { <-c; srv.Unmount() }()
	srv.Wait()
}
