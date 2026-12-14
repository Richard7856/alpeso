// CLABE: 18 dígitos = banco (3) + plaza (3) + cuenta (11) + dígito verificador (1).
// Se valida en el celular para avisar de un dedo equivocado antes de mandar
// nada, y otra vez en el servidor porque lo que manda el celular no se cree.

const PESOS = [3, 7, 1];

/** Propósito: quitar espacios y guiones que la gente pega al copiar la CLABE de su banco. */
export function limpiarClabe(texto: string): string {
  return texto.replace(/[\s-]/g, "");
}

/** Propósito: revisar formato y dígito verificador (algoritmo de Banxico, pesos 3-7-1 módulo 10). */
export function clabeValida(clabe: string): boolean {
  if (!/^[0-9]{18}$/.test(clabe)) return false;
  let suma = 0;
  for (let i = 0; i < 17; i++) {
    suma += (Number(clabe[i]) * PESOS[i % 3]) % 10;
  }
  return (10 - (suma % 10)) % 10 === Number(clabe[17]);
}
