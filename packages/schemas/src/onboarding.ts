import { z } from 'zod';
import { ChefFigure } from './discovery';
import { ChefStatus, FoodType, ReviewStatus } from './enums';
import { Paise } from './money';

/** Stored as shown: G07 prints the course as-is. */
export const SignatureCourse = z.enum(['Starter', 'Main', 'Dessert', 'Snack', 'Thali']);
export type SignatureCourse = z.infer<typeof SignatureCourse>;

export const MAX_SIGNATURE_DISHES = 6;
export const MIN_SIGNATURE_DISHES = 3;

export const OnboardingStep = z.enum(['profile', 'dishes', 'price', 'days']);
export type OnboardingStep = z.infer<typeof OnboardingStep>;

export const SaveProfileBody = z
  .object({
    displayName: z.string().trim().min(2).max(60),
    figure: ChefFigure,
  })
  .meta({ id: 'SaveProfileBody' });
export type SaveProfileBody = z.infer<typeof SaveProfileBody>;

export const DishBody = z
  .object({
    name: z.string().trim().min(2).max(60),
    course: SignatureCourse,
    foodType: FoodType,
    description: z.string().trim().max(90).optional(),
    /** From POST /uploads?kind=dish; null removes the photo. */
    photoKey: z.string().max(200).nullable().optional(),
  })
  .meta({ id: 'DishBody' });
export type DishBody = z.infer<typeof DishBody>;

export const SignatureDish = z
  .object({
    id: z.string(),
    name: z.string(),
    course: z.string(),
    foodType: FoodType,
    description: z.string().nullable(),
    reviewStatus: ReviewStatus,
    /** Path under the API, e.g. /v1/media/dish/…; null without a photo. */
    photoUrl: z.string().nullable(),
  })
  .meta({ id: 'SignatureDish' });
export type SignatureDish = z.infer<typeof SignatureDish>;

/** ₹500 to ₹10,000 in ₹100 steps (C03 stepper). */
export const SavePriceBody = z
  .object({
    pricePerGuestPaise: Paise.min(50_000)
      .max(1_000_000)
      .refine((p) => p % 10_000 === 0, 'Whole ₹100 steps'),
  })
  .meta({ id: 'SavePriceBody' });

export const PriceResult = z
  .object({ pricePerGuestPaise: Paise, earnPerGuestPaise: Paise })
  .meta({ id: 'PriceResult' });

/** 0 = Sunday. */
export const SaveCookingDaysBody = z
  .object({ weekdays: z.array(z.number().int().min(0).max(6)).max(7) })
  .meta({ id: 'SaveCookingDaysBody' });

export const Onboarding = z
  .object({
    chef: z
      .object({
        id: z.string(),
        displayName: z.string(),
        figure: ChefFigure.nullable(),
        status: ChefStatus,
      })
      .nullable(),
    dishes: z.array(SignatureDish),
    pricePerGuestPaise: Paise.nullable(),
    earnPerGuestPaise: Paise.nullable(),
    cookingDays: z.array(z.number().int()),
    missing: z.array(OnboardingStep),
  })
  .meta({ id: 'Onboarding' });
export type Onboarding = z.infer<typeof Onboarding>;
