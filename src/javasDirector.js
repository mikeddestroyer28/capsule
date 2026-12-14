// Javas's script: short lines for each "moment", plus two tiny helpers.
// Everything here runs in the browser. Nothing is sent anywhere.
//
// VOICE_MODE:
//   'auto'   -> use recorded files if public/javas/welcome-1.mp3 (or .wav .m4a .ogg) exists,
//               otherwise the browser's own voice
//   'always' -> only recorded files (a missing file means captions only)
//   'never'  -> only the browser's own voice
export const VOICE_MODE = 'auto'

// Keep every line on its own row, in single quotes. The voice tool reads this file.
export const LINES = {
  welcome: [
    'Good day. I am Javas. Make yourself at home, and take your time.',
    'Welcome. Do look around. I shall stay quiet unless I have something useful to say.',
    'Ah, a visitor. Splendid. I look after the capsules here.',
  ],
  welcome_back: [
    'Welcome back. The capsules missed you.',
    'Back again. Splendid. Shall we send something into the future?',
    'Good to see you again. Time, as ever, is on the move.',
  ],
  idle_home: [
    'Whenever you are ready, the button is just there. No rush. Time is not going anywhere.',
    'I am told hesitation is the first step of every great prediction.',
  ],
  showcase: [
    'These are only examples. Yours will be better, naturally.',
    'Each capsule is sealed, hidden, and delivered back on the day you choose.',
    'Sealed, silent, and patient. Rather like me.',
  ],

  step_0: [
    'Welcome aboard. First things first: what shall I call you?',
    'We have arrived. Let us begin with your name.',
    'Safely through. Now, who am I speaking with?',
  ],
  step_1: [
    'A pleasure. Now, where shall I deliver your capsule?',
    'Lovely to meet you. An email address, if you would.',
    'A fine name. Now, where do we send it?',
  ],
  step_2: [
    'Now the interesting part. Be bold, and be specific. Vague predictions are impossible to win.',
    'Say what you think will happen. If you want it sharper, I can help.',
    'Your prediction. Make it something future you can check.',
  ],
  step_3: [
    'When shall it return? A week, a decade, any day at all.',
    'Choose the moment. Patience tends to make predictions more impressive.',
    'Time to pick a date. I shall guard it until then.',
  ],
  step_4: [
    'Everything is in order. Have a last look, then launch.',
    'One last look. After this, it stays sealed.',
    'Ready when you are. I do enjoy a launch.',
  ],

  step_2_video: [
    'A video message to the future. Do speak plainly, and try not to blink too much.',
    'Lights, camera, time travel. Record it, or choose a clip you already have.',
    'Say it to the person you will be on the day. They will be thrilled, or mortified.',
  ],
  step_2_photo: [
    'Photographs. Choose the ones you will want to see again.',
    'Pick a few pictures. Future you will love a good look back.',
    'Photos always age well. Choose with care.',
  ],
  step_2_voice: [
    'A voice note. Do speak up. Future you will want to hear exactly how you sounded.',
    'Say it out loud, and mean it. Voices age far better than we do.',
    'Press record when you are ready. I promise not to listen.',
  ],

  idle_0: [
    'No hurry. Your name is all I need.',
    'Still here. Just your name, whenever you like.',
  ],
  idle_1: [
    'Your email is only used to bring the capsule back to you.',
    'Still there? Only the email, and it is never shown publicly.',
  ],
  idle_2: [
    'Stuck? Even a rough guess is a fine start. I can sharpen it afterwards.',
    'Not sure what to predict? Sport, work, money, a friend\'s wedding. Anything checkable.',
  ],
  idle_3: [
    'If you cannot decide, one year is a classic.',
    'Torn on the date? Pick a year. Future you will be intrigued.',
  ],
  idle_4: [
    'Whenever you are ready, the launch button awaits.',
    'The capsule is ready. So, I suspect, are you.',
  ],

  idle_2_video: [
    'Camera shy? It stays sealed until the day, so nobody will see it before then.',
    'Take your time. A first take is allowed to be dreadful.',
  ],
  idle_2_photo: [
    'Up to six photos. Choose the ones that matter most.',
    'No rush. The best pictures are usually the ones you almost skipped.',
  ],
  idle_2_voice: [
    'Nothing to say? Tell them what is on your mind right now. That is enough.',
    'Take your time. Voice notes are allowed to ramble.',
  ],

  memory_video: [
    'Splendid. That is safely in the capsule.',
    'Marvellous footage. I shall keep it under lock and key.',
  ],
  memory_photo: [
    'A fine choice. Sealed away it goes.',
    'Lovely picture. It shall wait patiently.',
  ],
  memory_voice: [
    'Lovely. Your voice is sealed away.',
    'Splendid. I shall guard that recording with my life.',
  ],

  prediction_pause: [
    'That is shaping up nicely.',
    'Good. Do keep going.',
    'I can make that sharper, if you like. The button is just below.',
  ],
  when_soon: [
    'Within the week. Ambitious. Brave. Possibly reckless.',
    'That is soon. I admire the confidence.',
  ],
  when_long: [
    'A good few years. Patience, I admire.',
    'The long game. Excellent.',
  ],
  when_decade: [
    'A decade. I shall try to remain fashionable.',
    'Ten years or more. I shall be here, presumably, a little older.',
  ],
  applied: [
    'Much sharper. Future you will thank you.',
    'Now that is a checkable claim.',
  ],
  error_repeat: [
    'Something small seems to be in the way. The message in red will tell you what is missing.',
    'Nearly there. Check the line in red.',
  ],
  launched: [
    'Launched. Your capsule returns on the day you chose. Do try to forget about it.',
    'And away it goes. I shall see you on the day.',
    'Capsule away. Mark the date in your mind, or rather, do not.',
  ],
  music_on: [
    'A fine choice of soundtrack.',
    'Music. Now it feels like a proper mission.',
  ],
  mode_voice: [
    'At your service.',
  ],

  check_inbox: [
    'Check your inbox. The link inside will unlock this page by itself.',
    'The link is on its way. Do check your inbox, and your spam folder, just in case.',
  ],
  verified: [
    'Verified. Splendid. Now, your prediction.',
    'Confirmed. Splendid. Shall we continue?',
  ],
  locked_in: [
    'Capsule locked in. Do try to forget about it.',
    'Locked in, and sealed. Now, forget all about it.',
  ],
}

// Pick a line for a moment, avoiding the one used last time
export function pickLine(moment, lastIdx) {
  const list = LINES[moment]
  if (!list || !list.length) return null
  let i = Math.floor(Math.random() * list.length)
  if (list.length > 1 && lastIdx && lastIdx[moment] === i) i = (i + 1) % list.length
  if (lastIdx) lastIdx[moment] = i
  return { text: list[i], id: moment + '-' + (i + 1) }
}

// Fill in {name} and {date} if a line ever uses them
export function fill(text, vars) {
  const v = vars || {}
  return String(text || '')
    .replace(/\{name\}/g, v.name || 'traveller')
    .replace(/\{date\}/g, v.date || 'the day')
}