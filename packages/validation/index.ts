import { z } from 'zod';

export const loginSchema = z.object({
  phoneNumber: z.string().min(10, 'Phone number must be at least 10 digits'),
  password: z.string().optional(), // Nullable for OTP
  otp: z.string().optional(),
});

export const registerSchema = z.object({
  phoneNumber: z.string().regex(
    /^[6-9]\d{9}$/,
    'Enter a valid 10-digit Indian mobile number'
  ),
  password: z.string()
    .min(8, 'Password must be at least 8 characters')
    .max(72, 'Password is too long'),
  languagePref: z.enum(['ta', 'en']).default('ta'),
});

export const offenceSchema = z.object({
  act: z.enum(['BNS', 'IPC', 'SPECIAL']),
  section: z.string().min(1),
  isBailable: z.boolean().optional(),
  maxSentenceYears: z.number().positive().optional(),
  punishableWithDeathOrLife: z.boolean().default(false),
});

export const accusedSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  custodyStartDate: z.coerce.date().optional(),
  isFirstTimeOffender: z.boolean().optional(),
  otherPendingCases: z.boolean().default(false),
  offences: z.array(offenceSchema).default([]),
});

export const caseIntakeSchema = z.object({
  policeStation: z.string().min(1, 'Police station is required'),
  districtId: z.never().optional(),
  firNumber: z.string().optional(),
  cnrNumber: z.string().optional(),
  chargesheetFiledOn: z.coerce.date().optional(),
  accused: accusedSchema.optional(),
});

export const jurisdictionAssignmentSchema = z.object({
  districtId: z.string().trim().min(1).max(100),
  verificationNote: z.string().trim().min(20).max(2000),
  sourceReference: z.string().trim().min(3).max(250),
}).strict();

export const aiOverrideSchema = z.object({
  caseId: z.string().uuid(),
  reason: z.string().min(10, 'Override reason must be detailed'),
  newStatus: z.string(),
});

export const eligibilityReviewSchema = z
  .object({
    decision: z.enum(['CONFIRMED', 'OVERRIDDEN']),
    note: z.string()
      .trim()
      .min(10, 'Note must be at least 10 characters'),
    overrideOverall: z.enum([
      'ELIGIBLE_NOW',
      'ELIGIBLE_SOON',
      'NOT_ELIGIBLE',
      'NEEDS_DATA'
    ]).optional(),
  })
  .refine(
    (data) =>
      data.decision === 'OVERRIDDEN'
        ? !!data.overrideOverall
        : data.overrideOverall === undefined,
    {
      message: 'overrideOverall is required only when decision is OVERRIDDEN',
      path: ['overrideOverall'],
    }
  );