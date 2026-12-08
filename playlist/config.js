// Public settings only. Tokens are entered at login, never committed here.
const localPlaylist = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  || /^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./.test(location.hostname);
window.FUARTET_PLAYLIST_API = '';
window.FUARTET_PLAYLIST_GITHUB = localPlaylist ? null : {
  repository: 'lupynos/fuartet-playlist', branch: 'main', path: 'playlist.json',
};
