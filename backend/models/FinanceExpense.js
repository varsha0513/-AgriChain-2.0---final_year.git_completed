const mongoose = require('mongoose');

const EXPENSE_CATEGORIES = [
  'InputPurchase',
  'Operational',
  'Labour',
  'Transport',
  'Storage',
  'Equipment',
  'Other',
];

const financeExpenseSchema = new mongoose.Schema(
  {
    farmer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    category: {
      type: String,
      enum: EXPENSE_CATEGORIES,
      required: true,
      index: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'Expense amount must be an integer number of paise',
      },
    },
    expenseDate: {
      type: Date,
      required: true,
      index: true,
    },
    source: {
      type: String,
      enum: ['Recorded', 'SelfReported'],
      default: 'SelfReported',
      index: true,
    },
    verified: {
      type: Boolean,
      default: false,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  { timestamps: true }
);

financeExpenseSchema.index({ farmer: 1, expenseDate: -1 });

module.exports = mongoose.model('FinanceExpense', financeExpenseSchema);
module.exports.EXPENSE_CATEGORIES = EXPENSE_CATEGORIES;
