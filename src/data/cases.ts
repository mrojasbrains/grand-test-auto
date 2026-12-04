import type { Difficulty, RoomId } from './rooms';

import type { Look } from '../world/character';

export type { Look };

// Comedy behaviour a patient can have; none of it costs points.
export type Quirk = 'skateboard' | 'forgetful' | 'levitate' | 'fidget' | 'mannequin';

export interface CaseDef {
  id: string;
  title: string;
  topic: string;
  difficulty: Difficulty | 'practice';
  patientName: string;
  look: Look;
  quirk?: Quirk;
  metal?: boolean;
  boss: string[];
  patientLine?: string;
  answer: RoomId;
  why: string;
  clues: [string, string];
}

export const PRACTICE_CASE: CaseDef = {
  id: 'practice',
  title: 'Practice Round',
  topic: 'Training',
  difficulty: 'practice',
  patientName: 'Dummy Dan',
  look: { model: 'BaseCharacter', scale: 1 },
  quirk: 'mannequin',
  boss: [
    'Welcome to your first day, intern. I\'m Dr. Mehra. Let\'s do a practice run.',
    'Dummy Dan is our training mannequin. Pretend he fell and we only need a picture of his skull bone. No timer, no pressure.',
  ],
  patientLine: '...',
  answer: 'xray',
  why: 'X-rays show damage to solid structures like the skull. When only the bone matters, it is the simplest picture.',
  clues: [
    'We only care about the bone, not the brain.',
    'The simple, old-school bone picture: the X-RAY room.',
  ],
};

export const CASES: CaseDef[] = [
  // ---------------- EASY ----------------
  {
    id: 'kyle',
    title: 'Kickflip Kyle',
    topic: 'Skull injury',
    difficulty: 'easy',
    patientName: 'Kyle',
    look: { model: 'Casual_Male', scale: 0.92, colors: { Shirt: '#f4d35e', Pants: '#3d5a80' } },
    quirk: 'skateboard',
    boss: [
      'Skateboard fall. Teenager, conscious, cracking jokes.',
      'His mom only wants to know if the skull is cracked. Just a quick picture of the bone.',
    ],
    patientLine: 'Bro, it was a sick kickflip though. Mostly.',
    answer: 'xray',
    why: 'X-rays show damage to solid structures like the skull, the bony casing of the brain. No brain detail or slices needed.',
    clues: ['We only care about the bone, not the brain.', 'The simple, old-school bone picture.'],
  },
  {
    id: 'codered',
    title: 'Code Red in Bay 3',
    topic: 'Stroke',
    difficulty: 'easy',
    patientName: 'Mr. Sharma',
    look: { model: 'Casual_Bald', scale: 1, colors: { Shirt: '#9db4c0', Pants: '#5c6b73' } },
    boss: [
      '62-year-old, face drooping, slurred speech. Possible stroke!',
      'I need to know if there\'s bleeding in the brain within minutes. Fastest scan we have!',
    ],
    patientLine: 'Wha... what\'s happening? My arm won\'t lift.',
    answer: 'ct',
    why: 'CT is fast and shows acute bleeding well. CT means speed and bones; in a stroke emergency, minutes matter.',
    clues: ['Speed is everything here.', 'The fast X-ray scanner.'],
  },
  {
    id: 'twitcher',
    title: 'The Night Twitcher',
    topic: 'Sleep',
    difficulty: 'easy',
    patientName: 'Priya',
    look: { model: 'Casual_Female', scale: 0.97, colors: { Shirt: '#b388eb' } },
    quirk: 'fidget',
    boss: [
      'Sleep lab referral. She sleeps nine hours and wakes up wrecked.',
      'We need to record her brainwaves all night to see which sleep stages she actually reaches.',
    ],
    patientLine: 'My partner says I twitch like a fish all night. Rude, but probably true.',
    answer: 'eeg',
    why: 'EEG records the brain\'s electrical activity and is used to study sleep. Each sleep stage has its own wave pattern.',
    clues: ['We\'re recording the brain\'s electrical activity.', 'Electrodes stuck on the scalp.'],
  },
  {
    id: 'zara',
    title: 'Zoned-Out Zara',
    topic: 'Epilepsy',
    difficulty: 'easy',
    patientName: 'Zara',
    look: { model: 'Casual2_Female', scale: 0.74, colors: { Shirt: '#ff8fab' } },
    boss: [
      'Zara blanks out for ten seconds at a time. Her teacher thinks she\'s daydreaming.',
      'The neurologist suspects epilepsy and wants to catch the abnormal electrical spikes in her brain.',
    ],
    patientLine: 'Sorry, what? Did you say something?',
    answer: 'eeg',
    why: 'EEG is used to diagnose epilepsy: seizures show up as abnormal electrical spikes in the brainwave recording.',
    clues: ['Seizures are electrical storms in the brain.', 'Same room as the sleep-study patients.'],
  },
  {
    id: 'headache',
    title: 'The Headache That Won\'t Quit',
    topic: 'Tumour',
    difficulty: 'easy',
    patientName: 'Mrs. D\'Souza',
    look: { model: 'Casual3_Female', scale: 0.98, colors: { Shirt: '#90be6d' } },
    boss: [
      'Months of headaches and blurry vision. Suspected brain tumour.',
      'The surgeon wants the most detailed soft-tissue picture we can get.',
    ],
    patientLine: 'Please tell me it\'s just stress. It\'s probably stress.',
    answer: 'mri',
    why: 'MRI gives very high-resolution structural images and is best for soft tissue and tumours. MRI means detail.',
    clues: ['We want the most detail, not the most speed.', 'The giant magnet.'],
  },

  // ---------------- MEDIUM ----------------
  {
    id: 'crate',
    title: 'Crate Guy',
    topic: 'Lesion',
    difficulty: 'medium',
    patientName: 'Bruno',
    look: { model: 'Worker_Male', scale: 1.06 },
    boss: [
      'A crate fell on his head at the warehouse. Ever since, he\'s rude and short-tempered. Totally different person.',
      'We need X-ray cross-sections of the brain to find where the lesion is.',
    ],
    patientLine: 'I\'m NOT rude. Move.',
    answer: 'ct',
    why: 'A CT (CAT) scan gives a detailed picture of brain lesions using X-ray slices, so we can see where the damage is.',
    clues: ['Think of how we find where a lesion is.', 'X-ray slices of the brain.'],
  },
  {
    id: 'memories',
    title: 'Happy Thoughts, Sad Thoughts',
    topic: 'Memory and emotion',
    difficulty: 'medium',
    patientName: 'Leo',
    look: { model: 'Casual2_Male', scale: 1.02, colors: { Shirt: '#48cae4' } },
    boss: [
      'Healthy volunteer. He\'ll recall his happiest and saddest memories.',
      'We need to see which brain areas become active while he remembers, with a picture every few seconds.',
    ],
    patientLine: 'Happiest memory? Easy. Free biryani day at college.',
    answer: 'fmri',
    why: 'fMRI takes MRI images every 1 to 4 seconds and tracks blood flow, showing which areas are active during a task.',
    clues: ['We want activity, not just structure.', 'The magnet, but the version that tracks blood flow.'],
  },
  {
    id: 'veteran',
    title: 'The Veteran',
    topic: 'Stroke follow-up',
    difficulty: 'medium',
    patientName: 'Mr. Gill',
    look: { model: 'Soldier_Male', scale: 1.03 },
    metal: true,
    boss: [
      'Mild stroke three weeks ago. We need a structural look for any lasting damage.',
      'Normally I\'d say use the best soft-tissue scanner we have... go talk to him first.',
    ],
    patientLine: 'Heads up, kid. I\'ve still got shrapnel in my shoulder from my service days.',
    answer: 'ct',
    why: 'Metal and MRI\'s giant magnets do not mix, so MRI is out. CT uses X-rays, not magnets, and still shows structure.',
    clues: ['Metal and giant magnets don\'t mix.', 'The X-ray scanner that takes slices.'],
  },
  {
    id: 'professor',
    title: 'Professor Forgetful',
    topic: 'Alzheimer\'s',
    difficulty: 'medium',
    patientName: 'Prof. Iyer',
    look: { model: 'OldClassy_Male', scale: 0.98, colors: { Shirt: '#8d6e63' } },
    quirk: 'forgetful',
    boss: [
      'Retired professor. Forgetting names, getting lost on his own campus. Possible Alzheimer\'s.',
      'The neurologist wants a map of how his brain uses sugar AND a detailed anatomy picture, in one scan.',
    ],
    patientLine: 'Have we met? Terribly sorry, names keep slipping away lately.',
    answer: 'petct',
    why: 'PET-CT does both: PET maps glucose (sugar) use with a radioactive tracer, CT adds the anatomy. Dementia and Alzheimer\'s are top uses.',
    clues: ['Two machines in one.', 'Radioactive sugar tracer plus X-ray slices.'],
  },

  // ---------------- HARD ----------------
  {
    id: 'taxi',
    title: 'The Taxi Driver Study',
    topic: 'Memory and brain structure',
    difficulty: 'hard',
    patientName: 'Ravi',
    look: { model: 'Casual3_Male', scale: 1.0, colors: { Shirt: '#ffd166' } },
    boss: [
      'We\'re comparing the size of the hippocampus in veteran taxi drivers and bus drivers.',
      'Healthy volunteers, so no radiation. Just the sharpest structural picture possible. No task, he just lies there.',
    ],
    patientLine: 'Twenty years of driving. I know every shortcut in this city.',
    answer: 'mri',
    why: 'MRI gives very high-resolution structural images of soft tissue without radiation. We are measuring size, not activity.',
    clues: ['We\'re measuring size, not activity.', 'The giant magnet, no task needed.'],
  },
  {
    id: 'surgeon',
    title: 'The Surgeon\'s Map',
    topic: 'Tumour and language',
    difficulty: 'hard',
    patientName: 'Ananya',
    look: { model: 'Suit_Female', scale: 0.96 },
    boss: [
      'She has a tumour near the language areas of her brain.',
      'Before surgery, the surgeon wants to see which areas become active while she names pictures, so they avoid cutting them.',
    ],
    patientLine: 'Cat. Dog. ...Is that a toaster?',
    answer: 'fmri',
    why: 'fMRI tracks brain activity during a task (naming pictures), showing which areas do the work before surgery.',
    clues: ['We need to watch the brain working during a task.', 'The magnet that tracks blood flow.'],
  },
  {
    id: 'monk',
    title: 'The Monk Study',
    topic: 'Brainwaves and meditation',
    difficulty: 'hard',
    patientName: 'Brother Tenzin',
    look: { model: 'Kimono_Male', scale: 0.99, colors: { Clothes: '#c1502e' } },
    quirk: 'levitate',
    boss: [
      'We\'re comparing long-time meditators with beginners.',
      'The question: do the experts produce more alpha waves while relaxed?',
    ],
    patientLine: '...',
    answer: 'eeg',
    why: 'Alpha waves (8 to 12 Hz, relaxed wakefulness) are an EEG pattern. Alpha, beta, theta and delta are all EEG rhythms.',
    clues: ['Alpha, beta, theta, delta: where do those words come from?', 'Electrodes on the scalp.'],
  },
  {
    id: 'arjun',
    title: 'Can Arjun Hear Me?',
    topic: 'Autism and hearing',
    difficulty: 'hard',
    patientName: 'Arjun',
    look: { model: 'Casual2_Male', scale: 0.6, colors: { Shirt: '#ef476f', Pants: '#073b4c' } },
    quirk: 'fidget',
    boss: [
      'Arjun is four and has autism. His parents think he might be deaf because he never reacts when they call him.',
      'We\'ll play a sound a hundred times and check whether his brain responds to it.',
    ],
    patientLine: '(Arjun keeps stacking blocks and does not look up.)',
    answer: 'erp',
    why: 'An ERP is the brain\'s EEG response to a specific stimulus, averaged over many repeats. It shows whether his brain registers the sound.',
    clues: ['We want the brain\'s response to one specific sound.', 'Brainwaves averaged over many repeats of the sound.'],
  },
];

export function casesFor(difficulty: Difficulty): CaseDef[] {
  return CASES.filter((c) => c.difficulty === difficulty);
}
