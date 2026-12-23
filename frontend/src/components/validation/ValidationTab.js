import React, { useState } from 'react';
import ValidationForm from './ValidationForm';
import ValidationHistory from './ValidationHistory';
import ValidationStatus from './ValidationStatus';

const KEY = 'vritti_validation_id';

// The open run is remembered, so a page reload during a run returns to it.
const ValidationTab = () => {
  const [validationId, setValidationId] = useState(() => localStorage.getItem(KEY));
  const open = id => {
    if (id) localStorage.setItem(KEY, id);
    else localStorage.removeItem(KEY);
    setValidationId(id);
  };
  if (validationId) return <ValidationStatus validationId={validationId} onClose={() => open(null)} />;
  return (
    <>
      <ValidationForm onSubmitted={open} />
      <ValidationHistory onOpen={open} />
    </>
  );
};

export default ValidationTab;
