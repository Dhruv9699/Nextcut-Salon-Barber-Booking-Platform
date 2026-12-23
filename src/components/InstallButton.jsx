import { useEffect, useState } from 'react'

let savedPrompt = null
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  savedPrompt = e
  window.dispatchEvent(new Event('can-install'))
})

export default function InstallButton() {
  const [canInstall, setCanInstall] = useState(!!savedPrompt)

  useEffect(() => {
    const show = () => setCanInstall(true)
    window.addEventListener('can-install', show)
    if (savedPrompt) show()
    return () => window.removeEventListener('can-install', show)
  }, [])

  async function install() {
    await savedPrompt.prompt()
    savedPrompt = null
    setCanInstall(false)
  }

  if (!canInstall) return null
  return <button onClick={install}>Download app</button>
}