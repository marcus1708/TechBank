import mongoose, { Schema, Document } from 'mongoose';

export interface IPoupanca extends Document {
  usuario: mongoose.Types.ObjectId;
  saldoCentavos: number;
}

const PoupancaSchema = new Schema<IPoupanca>({
  usuario: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  saldoCentavos: { type: Number, required: true, default: 0 },
}, { autoCreate: false, autoIndex: false });

export default mongoose.model<IPoupanca>('Poupanca', PoupancaSchema);
