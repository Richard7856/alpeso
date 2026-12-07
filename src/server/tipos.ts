// Contratos entre la lógica de cobro y el mundo exterior (base de datos y Pey).
// Están como interfaces para poder probar la lógica con una base en memoria y
// un Pey simulado: Pey no tiene sandbox y cada prueba real cuesta un pago real.

// Propósito: llamar una función SQL por nombre. En producción es Supabase;
// en pruebas es Postgres en memoria con la misma migración.
export interface BaseDeDatos {
  rpc<T>(funcion: string, argumentos: Record<string, unknown>): Promise<T>;
}

export interface QrCreado {
  codiQrId: string;
  qrString: string;
}

export interface TransaccionPey {
  id: string;
  status: "PENDING" | "PAID";
  // En pesos, como lo manda Pey. Se convierte a centavos al registrar.
  amount: number;
  datePaid?: number;
}

export interface ClientePey {
  crearQr(datos: {
    montoCentavos: number;
    concepto: string;
    numRef: string;
    expiracionSeg: number;
    cobroId: string;
  }): Promise<QrCreado>;
  listarTransaccionesQr(codiQrId: string): Promise<TransaccionPey[]>;
}

export type EstadoCobro =
  | "creando"
  | "esperando_pago"
  | "pagada"
  | "fallida"
  | "cancelada";

export interface Cobro {
  cobro_id: string;
  cuenta_id: string;
  estado: EstadoCobro;
  estado_cuenta: string;
  monto_centavos: number;
  concepto: string | null;
  codi_qr_id: string | null;
  qr_string: string | null;
  expira_en: string | null;
  creado_en: string;
  requiere_revision: boolean;
  pagos: number;
}

export type ResultadoPago =
  | "registrado"
  | "duplicado"
  | "pago_extra"
  | "monto_distinto"
  | "cobro_desconocido";
