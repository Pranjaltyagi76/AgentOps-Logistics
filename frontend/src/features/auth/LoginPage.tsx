import { ArrowRight, Eye, EyeOff, GitCompareArrows, LogIn, Route, ShieldCheck } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'

import { useAuth } from '@/app/auth/context'
import { BackendWakingBanner } from '@/app/layout/BackendWakingBanner'
import { Brand } from '@/app/layout/Brand'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toApiError } from '@/lib/api'

const POINTS = [
  { icon: Route, title: 'See every step', text: 'Follow each tool call, policy lookup and decision an agent made.' },
  { icon: ShieldCheck, title: 'Know why it failed', text: 'Runs are scored against known answers and safety rules, with the cause and a suggested fix.' },
  { icon: GitCompareArrows, title: 'Catch what got worse', text: 'Compare versions on the same scenarios before you rely on a new one.' },
]

export function LoginPage() {
  const { session, loginOwner, loginDemo } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? '/dashboard'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)
  const [pending, setPending] = useState<'owner' | 'demo' | null>(null)
  const [error, setError] = useState<{ kind: 'owner' | 'demo'; message: string } | null>(null)

  if (session) return <Navigate to={from} replace />

  async function run(kind: 'owner' | 'demo', action: () => Promise<void>) {
    setPending(kind)
    setError(null)
    try {
      await action()
      navigate(from, { replace: true })
    } catch (err) {
      setError({ kind, message: toApiError(err).message })
    } finally {
      setPending(null)
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    void run('owner', () => loginOwner(email, password))
  }

  const problem = (kind: 'owner' | 'demo') =>
    error?.kind === kind ? <Alert variant="destructive"><AlertDescription>{error.message}</AlertDescription></Alert> : null

  return (
    <div className="flex min-h-svh flex-col app-canvas">
      <BackendWakingBanner />
      <main className="mx-auto grid w-full max-w-5xl flex-1 content-center items-center gap-10 p-6 lg:grid-cols-[1fr_24rem] lg:gap-20">
        <div className="flex flex-col gap-8">
          <Brand />
          <div className="flex flex-col gap-3">
            <h1 className="max-w-xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl">Know whether your logistics agents can be trusted</h1>
            <p className="max-w-lg text-pretty text-muted-foreground">Test AI agents on realistic delivery cases, see where they go wrong, and catch regressions.</p>
          </div>
          <ul className="hidden flex-col gap-5 lg:flex">
            {POINTS.map((p) => (
              <li key={p.title} className="flex gap-3">
                <p.icon className="mt-0.5 size-5 shrink-0 text-info" aria-hidden />
                <div className="max-w-md text-sm">
                  <p className="font-medium">{p.title}</p>
                  <p className="text-muted-foreground">{p.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <Card className="w-full max-w-sm justify-self-center py-6 lg:justify-self-end">
          <CardContent className="flex flex-col gap-6 px-6">
            <section className="flex flex-col gap-3" aria-labelledby="demo">
              <div>
                <h2 id="demo" className="font-semibold">Explore the demo</h2>
                <p className="text-sm text-muted-foreground">No account needed. See all results and run the rule-based agents.</p>
              </div>
              <Button type="button" size="lg" onClick={() => void run('demo', loginDemo)} disabled={pending !== null}>
                {pending === 'demo' ? 'Opening demo…' : 'Continue as demo viewer'} <ArrowRight aria-hidden />
              </Button>
              {problem('demo')}
            </section>

            <form onSubmit={onSubmit} className="flex flex-col gap-3 border-t pt-6" aria-labelledby="owner">
              <h2 id="owner" className="font-semibold">Owner sign-in</h2>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Input id="password" type={visible ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="pr-9" />
                  <Button type="button" variant="ghost" size="icon-sm" className="absolute inset-y-0 right-0.5 my-auto" aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => setVisible(!visible)}>
                    {visible ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                  </Button>
                </div>
              </div>
              {problem('owner')}
              <Button type="submit" variant="outline" disabled={pending !== null}>
                <LogIn aria-hidden /> {pending === 'owner' ? 'Signing in…' : 'Sign in'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </main>
    </div>
  )
}
