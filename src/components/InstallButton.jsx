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
    const hide = () => {
      savedPrompt = null
      setCanInstall(false)
    }
    window.addEventListener('can-install', show)
    window.addEventListener('appinstalled', hide)
    if (savedPrompt) show()
    return () => {
      window.removeEventListener('can-install', show)
      window.removeEventListener('appinstalled', hide)
    }
  }, [])

  async function install() {
    if (!savedPrompt) return
    const prompt = savedPrompt
    savedPrompt = null
    setCanInstall(false)
    await prompt.prompt()
  }

  if (!canInstall) return null
  return (
    <button type="button" onClick={install}>
      Download app
    </button>
  )
}