import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

/** shadcn's class helper: joins conditional classes and lets the last Tailwind utility win */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
