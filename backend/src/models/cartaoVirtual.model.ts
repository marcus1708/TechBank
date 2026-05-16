import mongoose, { Schema, Document } from 'mongoose';

export interface ICartaoVirtual extends Document {
  usuario: mongoose.Types.ObjectId;
  numero: string;
  cvv: string;
  validade: string;
  limite: number;
  bloqueado: boolean;
}

const CartaoVirtualSchema: Schema = new Schema(
  {
    usuario: {
      type: Schema.Types.ObjectId,
      ref: 'Usuario',
      required: true
    },

    numero: {
      type: String,
      required: true,
      unique: true
    },

    cvv: {
      type: String,
      required: true
    },

    validade: {
      type: String,
      required: true
    },

    limite: {
      type: Number,
      default: 1000
    },

    bloqueado: {
      type: Boolean,
      default: false
    }
  },
  {
    timestamps: true
  }
);

export default mongoose.model<ICartaoVirtual>(
  'CartaoVirtual',
  CartaoVirtualSchema
);