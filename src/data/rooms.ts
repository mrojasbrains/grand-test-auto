export type Difficulty = 'easy' | 'medium' | 'hard';

export type RoomId = 'xray' | 'ct' | 'mri' | 'fmri' | 'petct' | 'erp' | 'eeg';

export interface RoomDef {
  id: RoomId;
  short: string;
  full: string;
  blurb: string;
  color: string;
  unlockedFrom: Difficulty;
}

export const DIFFICULTY_ORDER: Difficulty[] = ['easy', 'medium', 'hard'];

export const ROOMS: Record<RoomId, RoomDef> = {
  xray: {
    id: 'xray',
    short: 'X-RAY',
    full: 'X-Ray',
    blurb: 'A flat picture of bone. Good for cracks in the skull.',
    color: '#f2b134',
    unlockedFrom: 'easy',
  },
  ct: {
    id: 'ct',
    short: 'CT',
    full: 'CT Scan (Computerized Tomography)',
    blurb: 'Fast X-ray slices of the brain. Great for bleeding and bone.',
    color: '#4fa3e0',
    unlockedFrom: 'easy',
  },
  mri: {
    id: 'mri',
    short: 'MRI',
    full: 'MRI (Magnetic Resonance Imaging)',
    blurb: 'A giant magnet. The most detailed pictures of soft tissue.',
    color: '#8c6bd8',
    unlockedFrom: 'easy',
  },
  eeg: {
    id: 'eeg',
    short: 'EEG',
    full: 'EEG (Electroencephalogram)',
    blurb: 'Scalp electrodes that record the brain\'s electrical waves.',
    color: '#3cbf8a',
    unlockedFrom: 'easy',
  },
  fmri: {
    id: 'fmri',
    short: 'fMRI',
    full: 'fMRI (Functional MRI)',
    blurb: 'The magnet again, tracking blood flow to see which areas are active.',
    color: '#e0607e',
    unlockedFrom: 'medium',
  },
  petct: {
    id: 'petct',
    short: 'PET-CT',
    full: 'PET-CT (Positron Emission Tomography + CT)',
    blurb: 'Radioactive sugar tracer maps brain energy use, plus CT anatomy.',
    color: '#f07b3f',
    unlockedFrom: 'medium',
  },
  erp: {
    id: 'erp',
    short: 'ERP',
    full: 'ERP (Event-Related Potentials)',
    blurb: 'EEG responses to one repeated stimulus, averaged together.',
    color: '#2bb7c4',
    unlockedFrom: 'hard',
  },
};

export function isRoomOpen(room: RoomId, difficulty: Difficulty): boolean {
  const needed = DIFFICULTY_ORDER.indexOf(ROOMS[room].unlockedFrom);
  return DIFFICULTY_ORDER.indexOf(difficulty) >= needed;
}
