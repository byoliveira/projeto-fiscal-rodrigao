/**
 * Shim de tipos para ejs-mate (sem @types disponíveis).
 *
 * Assinatura compatível com Express `app.engine(ext, callback)`.
 */
declare module 'ejs-mate' {
  type Callback = (err: Error | null, rendered?: string) => void;
  const engine: (path: string, options: object, callback: Callback) => void;
  export default engine;
}
