import { LoginForm } from "./LoginForm";

export default function LoginPage() {
  return (
    <div className="flex min-h-[calc(100dvh-8rem)] items-center justify-center">
      <div className="w-full max-w-md space-y-6">
        <header className="text-center">
          <p className="system-title text-sm">[ System ]</p>
          <h1 className="page-title mt-2 text-[40px]">Player Login</h1>
        </header>
        <LoginForm />
      </div>
    </div>
  );
}
