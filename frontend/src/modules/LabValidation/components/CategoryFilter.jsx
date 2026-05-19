import React from 'react';

const CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'EDR/XDR', label: 'EDR/XDR' },
  { id: 'XDR', label: 'XDR' },
  { id: 'XDR/EDR', label: 'XDR/EDR' },
  { id: 'SIEM', label: 'SIEM' },
  { id: 'IAM', label: 'IAM' },
  { id: 'Cloud Security', label: 'Cloud Security' },
  { id: 'CNAPP', label: 'CNAPP' },
  { id: 'ITSM', label: 'ITSM' },
  { id: 'Monitoring', label: 'Monitoring' },
  { id: 'Network Security', label: 'Network Security' },
  { id: 'Firewall', label: 'Firewall' },
  { id: 'Email Security', label: 'Email Security' },
  { id: 'SOAR', label: 'SOAR' },
];

const CategoryFilter = ({ activeCategory, onCategoryChange, availableCategories = [] }) => {
  // If availableCategories is provided, filter to only show those + 'all'
  const categoriesToShow = availableCategories.length > 0
    ? CATEGORIES.filter(cat => cat.id === 'all' || availableCategories.includes(cat.id))
    : CATEGORIES;

  return (
    <div className="category-filters">
      {categoriesToShow.map((category) => (
        <button
          key={category.id}
          className={`category-btn ${activeCategory === category.id ? 'active' : ''}`}
          onClick={() => onCategoryChange(category.id)}
        >
          {category.label}
        </button>
      ))}
    </div>
  );
};

export default CategoryFilter;