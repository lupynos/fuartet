// Public server address only. Passwords and session secrets never belong here.
window.FUARTET_PLAYLIST_API = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  || /^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./.test(location.hostname)
  ? '' : 'https://fuartet-playlist.lukas-macur.workers.dev';
