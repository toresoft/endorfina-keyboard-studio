/** La parte di `app` di Electron che serve qui, così la logica si può provare senza Electron. */
export interface QuittableApp {
  on(event: 'before-quit', listener: (event: { preventDefault(): void }) => void): unknown;
  quit(): void;
}

/**
 * Alla prima richiesta di uscita blocca la chiusura, esegue `shutdown` (che chiude la tastiera
 * senza lasciare transazioni a metà) e poi riprova a uscire. Esce anche se `shutdown` fallisce.
 */
export function installGracefulQuit(app: QuittableApp, shutdown: () => Promise<void>): void {
  let state: 'running' | 'stopping' | 'done' = 'running';
  app.on('before-quit', (event) => {
    if (state === 'done') return;
    event.preventDefault();
    if (state === 'stopping') return;
    state = 'stopping';
    void shutdown()
      .catch(() => undefined)
      .then(() => {
        state = 'done';
        app.quit();
      });
  });
}
