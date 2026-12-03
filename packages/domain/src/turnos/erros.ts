/** O worker perdeu o turno (lease vencida, outro dono ou prazo de 60 s): nada foi gravado. */
export class ErroTurnoPerdido extends Error {
  readonly turnId: string;
  constructor(turnId: string) {
    super(`o worker perdeu o turno ${turnId}`);
    this.name = 'ErroTurnoPerdido';
    this.turnId = turnId;
  }
}

/** Chegou mensagem do lead no meio do turno: a resposta foi descartada e o turno terminou. */
export class ErroTurnoSubstituido extends Error {
  readonly turnId: string;
  constructor(turnId: string) {
    super(`o turno ${turnId} foi substituído por mensagem nova do lead`);
    this.name = 'ErroTurnoSubstituido';
    this.turnId = turnId;
  }
}
