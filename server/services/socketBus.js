// Lightweight socket bus — index.js injects the Socket.IO server here so
// services can emit events without circular imports.
let ioRef = null;

export function setIo(io) {
  ioRef = io;
}

export function getIo() {
  return ioRef;
}

/** Emit to a specific room, silently if not connected yet. */
export function emitTo(room, event, payload) {
  if (ioRef) ioRef.to(room).emit(event, payload);
}

/** Emit to everyone. */
export function emitAll(event, payload) {
  if (ioRef) ioRef.emit(event, payload);
}