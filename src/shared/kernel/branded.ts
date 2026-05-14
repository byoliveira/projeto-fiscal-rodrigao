/**
 * Branded types — primitivos com invariantes verificadas.
 *
 * Um `Brand<string, 'Foo'>` é estruturalmente `string` em runtime mas
 * o TypeScript não permite atribuir uma `string` qualquer onde se espera
 * uma `Foo`. O único caminho de criação é a factory `Foo.parse(input)`
 * que valida e retorna `Result<Foo, FooError>`.
 *
 * Exemplo:
 *   type Email = Brand<string, 'Email'>;
 *   const r = Email.parse('foo@bar');  // Result<Email, ValidationError>
 *   if (r.kind === 'ok') sendMail(r.value);  // ✓ tipo correto
 *
 * Isso elimina classes inteiras de bugs onde um string genérico é
 * tratado como tendo passado por validação.
 */

declare const BrandSymbol: unique symbol;

export type Brand<T, B extends string> = T & { readonly [BrandSymbol]: B };

/**
 * Cria uma factory para um branded type baseada em um schema.
 *
 * O TS reconhece o branded type como nominalmente distinto, mas
 * em runtime ele é apenas o tipo base.
 */
export function brand<T, B extends string>(value: T): Brand<T, B> {
  return value as Brand<T, B>;
}

/** Remove o brand — útil para serialização. */
export function unbrand<T, B extends string>(value: Brand<T, B>): T {
  return value;
}
