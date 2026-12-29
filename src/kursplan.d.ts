declare module 'virtual:kursplan' {
  const plan: { lektionen: { id: string; titel: string; thema: string; ziele: string[]; grammatik: string }[]; woerter: string[] };
  export default plan;
}
declare const __VERSION__: string;
