import React, { useState } from 'react';
import BacktestForm from './BacktestForm';
import BacktestHistory from './BacktestHistory';
import BacktestResults from './BacktestResults';
import BacktestComparison from './BacktestComparison';
import KillPanel from './validation/KillPanel';
import ProfilesScreen from './validation/ProfilesScreen';
import ValidationTab from './validation/ValidationTab';

const TABS = [['form', 'New Backtest'], ['validation', 'Validation'], ['history', 'History'], ['profiles', 'Profiles'], ['risk', 'Risk']];

const BacktestDashboard = () => {
  const [activeView, setActiveView] = useState('form');
  const [currentJobId, setCurrentJobId] = useState(null);
  const [compareJobIds, setCompareJobIds] = useState([]);

  const handleSubmitSuccess = (data) => {
    setCurrentJobId(data.job_id);
    setActiveView('results');
  };

  const handleViewResults = (jobId) => {
    setCurrentJobId(jobId);
    setActiveView('results');
  };

  const handleCompare = (jobIds) => {
    setCompareJobIds(jobIds);
    setActiveView('comparison');
  };

  const handleBackToHistory = () => {
    setActiveView('history');
    setCurrentJobId(null);
    setCompareJobIds([]);
  };

  return (
    <div style={{ paddingTop: '24px', paddingBottom: '24px' }}>
      {/* Tab Navigation */}
      <ul className="nav nav-tabs mb-4">
        {TABS.map(([view, label]) => (
          <li className="nav-item" key={view}>
            <button className={`nav-link ${activeView === view ? 'active' : ''}`} onClick={() => setActiveView(view)}>
              {label}
            </button>
          </li>
        ))}
        {activeView === 'results' && (
          <li className="nav-item">
            <button className="nav-link active">Results</button>
          </li>
        )}
        {activeView === 'comparison' && (
          <li className="nav-item">
            <button className="nav-link active">Comparison</button>
          </li>
        )}
      </ul>

      {activeView === 'form' && <BacktestForm onSubmitSuccess={handleSubmitSuccess} />}
      {activeView === 'validation' && <ValidationTab />}
      {activeView === 'profiles' && <ProfilesScreen />}
      {activeView === 'risk' && <KillPanel />}
      {activeView === 'history' && <BacktestHistory onViewResults={handleViewResults} onCompare={handleCompare} />}
      {activeView === 'results' && currentJobId && <BacktestResults jobId={currentJobId} onBack={handleBackToHistory} />}
      {activeView === 'comparison' && compareJobIds.length > 0 && <BacktestComparison jobIds={compareJobIds} onBack={handleBackToHistory} />}
    </div>
  );
};

export default BacktestDashboard;
