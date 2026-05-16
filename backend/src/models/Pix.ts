import mongoose, { Schema, Document } from 'mongoose';

export interface IPix extends Document {
    remetente: mongoose.Types.ObjectId;
    destinatario: mongoose.Types.ObjectId;
    valor: number;
    descricao?: string;
    status: 'pendente' | 'concluido' | 'cancelado';
}

const PixSchema: Schema = new Schema(
    {
        remetente: {
            type: Schema.Types.ObjectId,
            ref: 'Usuario',
            required: true
        },

        destinatario: {
            type: Schema.Types.ObjectId,
            ref: 'Usuario',
            required: true
        },

        valor: {
            type: Number,
            required: true
        },

        descricao: {
            type: String,
            default: ''
        },

        status: {
            type: String,
            enum: ['pendente', 'concluido', 'cancelado'],
            default: 'concluido'
        }
    },
    {
        timestamps: true
    }
);

export default mongoose.model<IPix>('Pix', PixSchema);