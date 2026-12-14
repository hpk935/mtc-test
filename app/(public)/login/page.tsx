'use client';

import { LoginForm } from '@/features/auth/components/login-form';

// Change Password is switched off for now: without onChangePassword the login
// form hides its button. To turn it back on, render ChangePasswordForm
// (features/auth/components/change-password-form.tsx) for a 'change-password'
// view and pass onChangePassword to switch to it.
export default function LoginPage() {
  return <LoginForm />;
}
