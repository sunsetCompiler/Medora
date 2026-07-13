export type MobilityLevel =
  | 'fully-mobile'
  | 'limited-mobility'
  | 'walking-stick'
  | 'wheelchair'
  | 'bedridden';

export const MOBILITY_LEVELS: { value: MobilityLevel; label: string }[] = [
  { value: 'fully-mobile', label: 'Fully mobile' },
  { value: 'limited-mobility', label: 'Limited mobility' },
  { value: 'walking-stick', label: 'Uses a walking stick' },
  { value: 'wheelchair', label: 'Wheelchair' },
  { value: 'bedridden', label: 'Bedridden' },
];

export interface PhysicalExercise {
  id: string;
  name: string;
  minutes: string;
  instructions: string;
  /** An alternate instruction for bedridden users, when the default assumes sitting/standing. */
  bedriddenInstructions?: string;
}

/**
 * Every exercise here is safe seated (or lying down, via
 * bedriddenInstructions), needs no equipment, and takes 2-5 minutes —
 * the same pool works for fully-mobile through wheelchair users
 * unchanged; only bedridden users get a reworded instruction for the
 * couple of exercises that otherwise assume sitting upright.
 */
const PHYSICAL_EXERCISES: PhysicalExercise[] = [
  {
    id: 'shoulder-rolls',
    name: 'Shoulder Rolls',
    minutes: '2 minutes',
    instructions: 'Slowly roll both shoulders forward 5 times, then backward 5 times. Breathe normally throughout.',
  },
  {
    id: 'arm-raises',
    name: 'Arm Raises',
    minutes: '3 minutes',
    instructions: 'Slowly raise both arms out to the sides up to shoulder height, then lower. Repeat 8-10 times.',
    bedriddenInstructions: 'Lying comfortably, slowly raise both arms toward the ceiling, then lower them to your sides. Repeat 8-10 times.',
  },
  {
    id: 'finger-stretches',
    name: 'Finger Stretches',
    minutes: '2 minutes',
    instructions: 'Spread your fingers as wide as you can, hold for 5 seconds, then make a gentle fist. Repeat 10 times with each hand.',
  },
  {
    id: 'neck-stretches',
    name: 'Neck Stretches',
    minutes: '2 minutes',
    instructions: 'Gently tilt your head toward one shoulder, hold for 5 seconds, then the other side. Repeat 3 times each side.',
  },
  {
    id: 'deep-breathing',
    name: 'Deep Breathing',
    minutes: '3 minutes',
    instructions: 'Breathe in slowly through your nose for 4 counts, hold for 2, breathe out through your mouth for 6 counts. Repeat 6 times.',
  },
  {
    id: 'seated-leg-raises',
    name: 'Seated Leg Raises',
    minutes: '3 minutes',
    instructions: 'Sitting upright, slowly straighten one leg out in front of you, hold for 3 seconds, then lower. Repeat 8 times per leg.',
    bedriddenInstructions: 'Lying down, slowly slide one heel up toward you bending the knee, then straighten it out again. Repeat 8 times per leg.',
  },
  {
    id: 'ankle-rotations',
    name: 'Ankle Rotations',
    minutes: '2 minutes',
    instructions: 'Lift one foot slightly and rotate your ankle slowly in circles, 5 times each direction, then switch feet.',
  },
];

export interface BrainActivity {
  id: string;
  name: string;
  minutes: string;
  instructions: string;
}

const BRAIN_ACTIVITIES: BrainActivity[] = [
  {
    id: 'memory-game',
    name: 'Memory Game',
    minutes: '3 minutes',
    instructions: 'Look around the room and pick 5 objects. Look away and try to name all 5 from memory.',
  },
  {
    id: 'pattern-recognition',
    name: 'Pattern Recognition',
    minutes: '3 minutes',
    instructions: 'Say this pattern aloud, then continue it 3 more times: red, blue, blue, red, blue, blue, ...',
  },
  {
    id: 'mental-arithmetic',
    name: 'Mental Arithmetic',
    minutes: '3 minutes',
    instructions: 'Starting from 100, count backward by 7: 100, 93, 86... Continue as far as you comfortably can.',
  },
  {
    id: 'colour-matching',
    name: 'Colour Matching',
    minutes: '2 minutes',
    instructions: 'Look around and name 5 things you can see that are the same colour as your shirt.',
  },
  {
    id: 'word-association',
    name: 'Word Association',
    minutes: '3 minutes',
    instructions: 'Start with the word "Garden." Say the first word that comes to mind, then a word for that word, and continue for 10 words.',
  },
  {
    id: 'number-sequence',
    name: 'Number Sequence',
    minutes: '2 minutes',
    instructions: 'What comes next? 2, 4, 6, 8, ___. Then try: 1, 3, 6, 10, ___.',
  },
  {
    id: 'recall-challenge',
    name: 'Recall Challenge',
    minutes: '3 minutes',
    instructions: 'Try to recall and describe, in order, everything you ate yesterday, from breakfast to dinner.',
  },
];

function dayOfYear(date: Date): number {
  const start = new Date(date.getFullYear(), 0, 0);
  const diff = date.getTime() - start.getTime();
  return Math.floor(diff / (1000 * 60 * 60 * 24));
}

/** Deterministically rotates through the catalog by calendar day — same activity all day, a new one tomorrow, no server or randomness involved. */
export function getTodaysPhysicalExercise(date: Date = new Date()): PhysicalExercise {
  return PHYSICAL_EXERCISES[dayOfYear(date) % PHYSICAL_EXERCISES.length];
}

export function getTodaysBrainActivity(date: Date = new Date()): BrainActivity {
  return BRAIN_ACTIVITIES[dayOfYear(date) % BRAIN_ACTIVITIES.length];
}

export function resolveExerciseInstructions(
  exercise: PhysicalExercise,
  mobility: MobilityLevel | null
): string {
  if (mobility === 'bedridden' && exercise.bedriddenInstructions) {
    return exercise.bedriddenInstructions;
  }
  return exercise.instructions;
}
