export default function Page() {
  return (
    <main style={{ width: '100%', height: '100dvh', overflow: 'hidden' }}>
      <iframe
        src="/index.html"
        title="MIMO Photobooth"
        allow="camera; autoplay"
        referrerPolicy="strict-origin-when-cross-origin"
        style={{ display: 'block', width: '100%', height: '100%', border: 0 }}
      />
    </main>
  )
}

