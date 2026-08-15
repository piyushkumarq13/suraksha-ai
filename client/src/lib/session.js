/** One anonymous session id per browser, shared by Quick SOS, chat, offline queue. */
export function getSessionId() {
  let id = localStorage.getItem('suraksha_session_id');
  if (!id) {
    id = `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem('suraksha_session_id', id);
  }
  return id;
}
