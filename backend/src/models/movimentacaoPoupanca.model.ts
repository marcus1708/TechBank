import mongoose, { Schema, Document } from 'mongoose';

export interface IMovimentacaoPoupanca extends Document {
  usuario: mongoose.Types.ObjectId;
  tipo: 'guardar' | 'resgatar';
  valorCentavos: number;
  conta: mongoose.Types.ObjectId;
  createdAt: Date;
}

const MovimentacaoSchema = new Schema<IMovimentacaoPoupanca>({
  usuario: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  tipo: { type: String, enum: ['guardar', 'resgatar'], required: true },
  valorCentavos: { type: Number, required: true },
  conta: { type: Schema.Types.ObjectId, ref: 'Conta', required: true },
}, { timestamps: true, autoCreate: false, autoIndex: false });

export default mongoose.model<IMovimentacaoPoupanca>('MovimentacaoPoupanca', MovimentacaoSchema);
