import React from 'react';
import BenchmarkPanel from './BenchmarkPanel';
import DisclosuresList from './DisclosuresList';
import GatesPanel from './GatesPanel';
import MonteCarloPanel from './MonteCarloPanel';
import MultipleTestingPanel from './MultipleTestingPanel';
import RegimePanel from './RegimePanel';
import SizingPanel from './SizingPanel';
import TimescalePanel from './TimescalePanel';
import VerdictBanner from './VerdictBanner';
import WalkForwardPanel from './WalkForwardPanel';
import { ErrorBox } from './common';

const ValidationReport = ({ report, onChanged }) => {
  const gate = name => (report.gates || []).find(g => g.gate === name);
  const why = (block, gateName) => {
    const record = gateName && gate(gateName);
    if (record && record.na_reason) return record.na_reason;
    if (report.status === 'failed') return 'the run failed before this stage';
    if (report.status !== 'completed') return 'the run has not finished';
    return `a "${report.kind}" run does not produce ${block}`;
  };
  return (
    <>
      <VerdictBanner report={report} onChanged={onChanged} />
      <ErrorBox>{report.error_message}</ErrorBox>
      <GatesPanel gates={report.gates} unavailable={why('gates')} />
      <WalkForwardPanel wfa={report.wfa} gate={gate('wfa')} unavailable={why('a walk-forward')} />
      <BenchmarkPanel benchmark={report.benchmark} sample={report.sample_disclosure} unavailable={why('a benchmark', 'benchmark')} />
      <MultipleTestingPanel data={report.multiple_testing} unavailable={why('multiple-testing statistics', 'multiple_testing')} />
      <MonteCarloPanel data={report.montecarlo} unavailable={why('a Monte Carlo', 'montecarlo')} />
      <TimescalePanel data={report.timescale} unavailable={why('timescale results', 'timescale')} />
      <RegimePanel gate={gate('regime')} unavailable={why('a regime split', 'regime')} />
      <SizingPanel sizing={report.sizing} unavailable={why('a position size', 'sizing')} />
      <DisclosuresList report={report} />
    </>
  );
};

export default ValidationReport;
