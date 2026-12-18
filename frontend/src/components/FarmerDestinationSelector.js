import React from 'react';
import { ShoppingCart, Sprout } from 'lucide-react';
import { FARMER_DESTINATION } from '../utils/authDestination';

const OPTIONS = [
  {
    value: FARMER_DESTINATION.STORE,
    title: 'Buy Agricultural Products',
    description: 'Browse the AgriChain Store after signing in.',
    icon: ShoppingCart,
  },
  {
    value: FARMER_DESTINATION.DASHBOARD,
    title: 'Manage Farm / Sell Crops',
    description: 'Open your farmer dashboard to manage batches and sales.',
    icon: Sprout,
  },
];

const FarmerDestinationSelector = ({ value, onChange }) => (
  <div className="space-y-2">
    <p className="text-sm font-medium text-gray-700">Farmer sign-in destination</p>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      {OPTIONS.map(({ value: optionValue, title, description, icon: Icon }) => {
        const selected = value === optionValue;
        return (
          <button
            key={optionValue}
            type="button"
            onClick={() => onChange(optionValue)}
            aria-pressed={selected}
            className={`rounded-lg border p-3 text-left transition-colors ${
              selected
                ? 'border-primary-600 bg-primary-50 ring-1 ring-primary-600'
                : 'border-gray-300 bg-white hover:bg-gray-50'
            }`}
          >
            <span className="flex items-center gap-2 text-sm font-semibold text-gray-900">
              <Icon className={`w-4 h-4 ${selected ? 'text-primary-600' : 'text-gray-500'}`} />
              {title}
            </span>
            <span className="mt-1 block text-xs text-gray-600">{description}</span>
          </button>
        );
      })}
    </div>
    <p className="text-xs text-gray-500">
      Other roles continue to their standard role dashboard.
    </p>
  </div>
);

export default FarmerDestinationSelector;
