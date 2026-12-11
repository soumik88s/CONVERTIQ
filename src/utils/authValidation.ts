import type { ValidationResult } from '../types/conversion';
import { validateEmail } from './validation';

export function validateDisplayName(name: string): ValidationResult {
  const trimmed = name.trim();
  if (trimmed.length < 2) {
    return { valid: false, error: 'Name must be at least 2 characters.' };
  }
  if (trimmed.length > 100) {
    return { valid: false, error: 'Name must be 100 characters or fewer.' };
  }
  return { valid: true };
}

export function validatePassword(password: string): ValidationResult {
  if (!password) {
    return { valid: false, error: 'Password is required.' };
  }
  if (password.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters long.' };
  }
  if (password.length > 128) {
    return { valid: false, error: 'Password must be 128 characters or fewer.' };
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return {
      valid: false,
      error: 'Password must contain at least one letter and one number.',
    };
  }
  return { valid: true };
}

export function validateConfirmPassword(
  password: string,
  confirmPassword: string
): ValidationResult {
  if (!confirmPassword) {
    return { valid: false, error: 'Please confirm your password.' };
  }
  if (password !== confirmPassword) {
    return { valid: false, error: 'Passwords do not match.' };
  }
  return { valid: true };
}

export interface SignupFormErrors {
  name?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
}

export function validateSignupForm(values: {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}): { valid: boolean; errors: SignupFormErrors } {
  const errors: SignupFormErrors = {};

  const nameRes = validateDisplayName(values.name);
  if (!nameRes.valid) errors.name = nameRes.error;

  const emailRes = validateEmail(values.email);
  if (!emailRes.valid) errors.email = emailRes.error;

  const passRes = validatePassword(values.password);
  if (!passRes.valid) errors.password = passRes.error;

  const confirmRes = validateConfirmPassword(values.password, values.confirmPassword);
  if (!confirmRes.valid) errors.confirmPassword = confirmRes.error;

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export interface LoginFormErrors {
  email?: string;
  password?: string;
}

export function validateLoginForm(values: {
  email: string;
  password: string;
}): { valid: boolean; errors: LoginFormErrors } {
  const errors: LoginFormErrors = {};

  const emailRes = validateEmail(values.email);
  if (!emailRes.valid) errors.email = emailRes.error;

  if (!values.password) {
    errors.password = 'Password is required.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}
