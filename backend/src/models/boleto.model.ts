import mongoose, { Document, Schema } from 'mongoose';

export interface IPagamentoBoleto extends Document {
  _id: string;
  usuario: mongoose.Types.ObjectId;
  codigo: string;
  valorCentavos: number;
  empresa: string;
  conta: mongoose.Types.ObjectId;
  createdAt: Date;
}

const PagamentoBoletoSchema = new Schema<IPagamentoBoleto>({
  _id: { type: String, required: true },
  usuario: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  codigo: { type: String, required: true },
  valorCentavos: { type: Number, required: true },
  empresa: { type: String, required: true },
  conta: { type: Schema.Types.ObjectId, ref: 'Conta', required: true },
}, { timestamps: true, autoCreate: false, autoIndex: false });

export default mongoose.model<IPagamentoBoleto>('PagamentoBoleto', PagamentoBoletoSchema);
