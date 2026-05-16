import mongoose, { Schema, Document } from 'mongoose';

export interface IFatura extends Document {
  cartao: mongoose.Types.ObjectId;
  descricao: string;
  valor: number;
  paga: boolean;
}

const FaturaSchema: Schema = new Schema(
  {
    cartao: {
      type: Schema.Types.ObjectId,
      ref: 'CartaoVirtual',
      required: true
    },

    descricao: {
      type: String,
      required: true
    },

    valor: {
      type: Number,
      required: true
    },

    paga: {
      type: Boolean,
      default: false
    }
  },
  {
    timestamps: true
  }
);

export default mongoose.model<IFatura>(
  'Fatura',
  FaturaSchema
);