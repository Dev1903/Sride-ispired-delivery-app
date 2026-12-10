import { useState } from 'react'
import Icon from '@/shared/ui/Icon.jsx'

function AuthModal({ client, onClose, onSuccess }) {
  const [mode, setMode] = useState('signin')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setError('')
    setBusy(true)
    const form = new FormData(event.currentTarget)
    const email = form.get('email').toString().trim()
    const password = form.get('password').toString()
    try {
      if (mode === 'signup') {
        const { data, error: authError } = await client.auth.signUp({
          email,
          password,
          options: { data: { display_name: form.get('name').toString().trim() } },
        })
        if (authError) throw authError
        if (!data.session) {
          setError('Check your email to confirm the account, then sign in here.')
          setMode('signin')
          return
        }
      } else {
        const { error: authError } = await client.auth.signInWithPassword({ email, password })
        if (authError) throw authError
      }
      onSuccess()
    } catch (authError) {
      setError(authError.message)
    } finally {
      setBusy(false)
    }
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="auth-title"><button className="modal-close" onClick={onClose} aria-label="Close dialog"><Icon name="close"/></button><span className="modal-mark"><Icon name="route"/></span><div className="section-kicker">YOUR WAYFARER ACCOUNT</div><h2 id="auth-title">{mode === 'signup' ? 'Come on in.' : 'Welcome back.'}</h2><p>Sign in to save journeys, post requests, and keep deliveries in sync.</p><form onSubmit={submit}>{mode === 'signup' && <label>Your name<input name="name" autoComplete="name" placeholder="Sunny Kumar" required/></label>}<label>Email address<input name="email" type="email" autoComplete="email" placeholder="you@example.com" required/></label><label>Password<input name="password" type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} minLength="6" placeholder="At least 6 characters" required/></label>{error && <div className="auth-error" role="alert">{error}</div>}<button className="primary-button modal-submit" disabled={busy} type="submit">{busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Sign in'} <Icon name="arrow" size={15}/></button></form><button className="auth-switch" onClick={() => { setMode(mode === 'signup' ? 'signin' : 'signup'); setError('') }}>{mode === 'signup' ? 'Already have an account? Sign in' : 'New to Wayfarer? Create an account'}</button></section></div>
}

export default AuthModal
