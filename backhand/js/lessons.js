/* The words: checkpoints, fault explanations, practice plan. */
(function (root) {
  'use strict';
  const STEPS = [
    { id: 'ready', t: -1.6, view: 'front', name: 'Ready', title: 'Grip and ready position',
      cue: 'Index knuckle on the top edge of the handle, other hand on the throat.',
      how: 'Hold the racket with its edge facing up, as if to hammer a nail with the frame. Put the base knuckle of your index finger on the flat top bevel: that is the Eastern backhand grip. Your other hand rests on the throat and turns the racket for you when you change grip.',
      why: 'This grip lets the strings face the net while your arm is out in front. With a forehand-side grip the face opens and the ball sails.',
      test: 'Put the racket edge-down on a table and pick it up. Your palm should be on top of the handle.',
      notes: [['throat', 'Other hand holds the throat', 90, 60], ['knee_r', 'Knees soft, weight forward', -80, 20]] },
    { id: 'turn', t: -.95, view: 'side', name: 'Turn', title: 'Turn as one unit',
      cue: 'The moment you see “backhand”, turn your shoulders and the racket together.',
      how: 'Pivot on the foot nearest the ball and let your other hand take the racket back. Do not swing the arm back on its own; it travels because your shoulders do.',
      why: 'Turning early is what buys time to hit in front. Most late backhands start with a late turn.',
      test: 'Your turn should be finished before the ball bounces on your side.',
      notes: [['shoulder_r', 'Front shoulder turns to the ball', -110, -30], ['hand_l', 'Other hand draws the racket back', 105, -20]] },
    { id: 'load', t: -.6, view: 'side', name: 'Load', title: 'Load with your back to the net',
      cue: 'Turn until your opponent could read your shirt number.',
      how: 'Shoulders turn about 120° from facing the net, hips about 90°. Look over your front shoulder, sit into your back leg and keep the racket head above your hand.',
      why: 'The gap between shoulders and hips stretches the trunk like a spring. In studies of skilled players, one-handers turn the shoulders 117 to 129° here, far more than two-handers.',
      test: 'Freeze here. Is your chin over your front shoulder?',
      notes: [['racket', 'Racket head up', 80, -30], ['chest', 'Shoulders about 120° round', -125, 10], ['knee_l', 'Weight on the back leg', 100, 10]] },
    { id: 'drop', t: -.14, view: 'side', name: 'Drop', title: 'Step in and drop the racket',
      cue: 'Front foot lands first, then the racket head falls below the ball.',
      how: 'Step towards the net with your front foot at about 45°. Let the racket fall until the end of the handle points at the ball, and let go with your other hand.',
      why: 'Topspin comes from swinging up to the ball, so the racket must start beneath it. The step gives your body a firm post to swing around.',
      test: 'At the lowest point the strings are level with your thigh, not your ribs.',
      notes: [['racket', 'Racket head below the ball', 60, -70], ['foot_r', 'Front foot planted', -95, -20], ['butt', 'Handle end leads', -90, 40]] },
    { id: 'contact', t: 0, view: 'side', name: 'Contact', title: 'Meet the ball out in front',
      cue: 'Long arm, firm wrist, ball ahead of your front foot.',
      how: 'Hit the ball about 20 cm ahead of your front foot, with the elbow almost straight and the strings facing your target or tipped slightly down. Your chest stays mostly side-on and your eyes stay on the ball.',
      why: 'The one-hander is met further forward than any other groundstroke. Out there the arm is long, the wrist is strong and the face is square. Behind your foot, all three fail together.',
      test: 'Stop at contact. Can you see the back of your hand and the ball in the same glance?',
      notes: [['ball', 'In front of the front foot', 25, 74], ['elbow_r', 'Arm nearly straight', -110, -40], ['chest', 'Chest still side-on', 120, -10], ['head', 'Eyes on the ball', 110, -10]] },
    { id: 'finish', t: .28, view: 'side', name: 'Finish', title: 'Reach through, then finish high',
      cue: 'Racket to the sky, other arm back like a wing.',
      how: 'Keep the strings travelling towards the target, then up. Send your other arm backwards at the same time and hold the finish for a second.',
      why: 'The arm going back stops your chest from spinning open, which keeps the racket on line. It also makes room for a full, relaxed swing.',
      test: 'You should be able to balance on your front foot until the ball bounces on the other side.',
      notes: [['racket', 'Racket finishes above your head', 105, 0], ['hand_l', 'Other arm goes back', 0, 55], ['foot_r', 'Balanced on the front foot', -85, -40]] }
  ];

  const FAULTS = {
    ideal: { head: 'This is a sound swing', does: 'Full turn, contact in front, long arm, low-to-high path.', fix: 'Change one slider at a time and watch what the ball does.' },
    late: { head: 'You are meeting the ball late', does: 'The racket has not come round yet, so the strings face the sideline and the ball slides out on your backhand side. The arm is jammed and loses speed.', fix: 'Turn sooner, not swing faster. Have your turn finished before the bounce, then drop-feed balls and freeze at contact to check it is ahead of your front foot.' },
    early: { head: 'You are reaching too far in front', does: 'The racket has already come round, so the ball is dragged across you, and you catch it off-centre.', fix: 'Let the ball come. Say “bounce”, breathe, “hit”.' },
    elbow: { head: 'Your elbow is leading', does: 'The elbow points at the net and the racket trails behind it, so the arm pushes instead of swings. The face opens, the ball floats, and the forearm takes the shock. A bent wrist at contact has been linked with more tennis elbow.', fix: 'Straighten the arm before you start forward. Shadow swing with a towel held at its corner: it only cracks if the arm is long.' },
    open: { head: 'Your chest is opening too soon', does: 'Your shoulders spin to the net before contact and drag the racket across the ball. Shots pull sideways and lose weight.', fix: 'Send your other hand backwards as the racket goes forward. Finish with your chest still facing the side fence.' },
    arm: { head: 'You are swinging with the arm only', does: 'With a small turn and no step, the big muscles add nothing. The ball lands short and slow.', fix: 'Turn until you look over your front shoulder, then step in. Throw a ball backhand-style, frisbee-like, to feel the trunk unwind.' },
    turn: { head: 'Your shoulder turn is short', does: 'A small turn shortens the swing and takes the trunk out of it, so the ball lacks depth.', fix: 'Use your other hand to pull the racket back until your chin is over your front shoulder.' },
    weight: { head: 'Your weight is staying back', does: 'You lean away as you hit, so there is less speed behind the ball and less control over the face.', fix: 'Land the front foot before the racket drops. Hold the finish balanced on that foot.' },
    flat: { head: 'Your swing is too level', does: 'There is almost no topspin to pull the ball down, so it only just clears the net and there is no margin.', fix: 'Start with the strings below the ball and finish above your head. Aim a metre over the net.' },
    steep: { head: 'You are brushing up too steeply', does: 'Most of the swing goes into spin and lift, so the ball loops up with little drive.', fix: 'Reach through towards the target before the racket goes up.' },
    wrist: { head: 'Your wrist is giving way', does: 'The racket head lags behind the hand and the face tips back, so the ball floats long. The angle changes on every hit.', fix: 'Set the wrist in the backswing and keep that angle through the ball. Squeeze your last two fingers just before contact.' },
    grip: { head: 'Your grip is on the forehand side', does: 'With a Continental grip the strings tip back when your arm is in front, so a topspin swing sends the ball long. It suits slice, not drive.', fix: 'Turn your hand until the index knuckle sits on the top bevel. Let your other hand do it at the throat during the turn.' },
    xgrip: { head: 'Your grip is very far round', does: 'An extreme grip closes the face. It helps with high balls but drives waist and low balls down.', fix: 'Move back towards the top bevel, or swing more steeply.' },
    openface: { head: 'Your racket face is too open', does: 'The strings point up at contact, so the ball climbs and lands deep or long.', fix: 'Show the ball the back of your hand, tipped slightly to the ground.' },
    closed: { head: 'Your racket face is too closed', does: 'The strings point down at contact, so the ball drives into the net or drops short.', fix: 'Keep the face quiet through the ball. Do not roll the forearm over it.' },
    soft: { head: 'You are holding back', does: 'A gentle swing is fine for learning, but the same shape at this speed lands short.', fix: 'Keep the shape and let the arm go looser, not harder.' }
  };

  const SLIDERS = [
    { k: 'turn', name: 'Shoulder turn', min: 40, max: 130, step: 1, unit: '°', ends: ['Facing the net', 'Back to the net'] },
    { k: 'contact', name: 'Contact, ahead of front foot', min: -20, max: 50, step: 1, unit: ' cm', ends: ['Late', 'Early'] },
    { k: 'elbow', name: 'Elbow angle at contact', min: 95, max: 172, step: 1, unit: '°', ends: ['Bent', 'Straight'] },
    { k: 'chest', name: 'Chest angle at contact', min: 15, max: 90, step: 1, unit: '°', ends: ['Facing the net', 'Side-on'] },
    { k: 'path', name: 'Swing path, upwards', min: 0, max: 50, step: 1, unit: '°', ends: ['Level', 'Steep'] },
    { k: 'face', name: 'Racket face, from the sound angle', min: -12, max: 12, step: .5, unit: '°', ends: ['Open', 'Closed'] },
    { k: 'wrist', name: 'Wrist give at contact', min: 0, max: 40, step: 1, unit: '°', ends: ['Firm', 'Floppy'] },
    { k: 'weight', name: 'Weight onto front foot', min: 0, max: 100, step: 5, unit: '%', ends: ['Stays back', 'Steps in'] },
    { k: 'effort', name: 'Swing speed', min: 55, max: 110, step: 1, unit: '%', ends: ['Easy', 'Full'] }
  ];

  const PLAN = [
    [5, 'Shadow swings', 'No ball. Ten slow swings, pausing at Load, Contact and Finish. Ten more at full pace.'],
    [8, 'Drop and hit', 'Stand side-on with the front foot already down. Drop the ball ahead of that foot and hit up over the net. Freeze at the finish.'],
    [7, 'Step and hit', 'A partner tosses from the net. Start in the ready position, turn, step, hit. Count how many land past the service line out of 20.'],
    [10, 'Bounce, hit', 'Rally cross-court at half pace. Say “bounce” when it lands and “hit” at contact. If “hit” feels rushed, turn sooner.'],
    [5, 'High and low', 'Mix heights. Bend your knees for low balls; for high ones step back so the ball drops to your waist, or take it early.']
  ];
  const LOOK = ['Pause as the ball bounces: your shoulders should already be turned.', 'Pause at contact: ball ahead of the front foot, gap between elbow and ribs, arm long.', 'Pause a moment later: other arm behind you, chest not yet facing the net.', 'Pause at the finish: head still, balanced on the front foot.'];

  root.Lessons = { STEPS, FAULTS, SLIDERS, PLAN, LOOK };
  if (typeof module !== 'undefined') module.exports = root.Lessons;
})(typeof window !== 'undefined' ? window : globalThis);
