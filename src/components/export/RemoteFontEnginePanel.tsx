import { ArrowClockwise, Cloud, Play, TerminalWindow } from '@phosphor-icons/react';
import type { BuildArtifact, BuildJob } from '../../domain/types';
import { useUiLocale } from '../../i18n/uiLocale';
import type {
  RemoteValidationResponse,
  ShapeTestResponse,
} from '../../services/fontEngineClient';

export interface RemoteFontEnginePanelProps {
  shouldShowServerSection: boolean;
  showAdvancedServer: boolean;
  isEngineConfigured: boolean;
  isConnected: boolean;
  isMockMode: boolean;
  checkingStatus: boolean;
  requiredReady: number;
  requiredTotal: number;
  blockingErrors: number;
  formatOtf: boolean;
  formatTtf: boolean;
  canSubmitBuild: boolean;
  submittingBuild: boolean;
  activePollingJobId: string | null;
  validatingRemote: boolean;
  remoteError: string | null;
  remoteValidation: RemoteValidationResponse | null;
  realArtifacts: BuildArtifact[];
  selectedArtifactId: string;
  shapeTestText: string;
  runningShapeTest: boolean;
  shapeTestError: string | null;
  shapeTestResult: ShapeTestResponse | null;
  buildJobs: BuildJob[];
  onSetShowAdvancedServer: (next: boolean) => void;
  onRefreshStatus: () => void;
  onSetFormatOtf: (next: boolean) => void;
  onSetFormatTtf: (next: boolean) => void;
  onSubmitBuild: () => void;
  onRunRemoteValidation: () => void;
  onSetSelectedArtifactId: (id: string) => void;
  onSetShapeTestText: (text: string) => void;
  onRunShapeTest: () => void;
}

export function RemoteFontEnginePanel({
  shouldShowServerSection,
  showAdvancedServer,
  isEngineConfigured,
  isConnected,
  isMockMode,
  checkingStatus,
  requiredReady,
  requiredTotal,
  formatOtf,
  formatTtf,
  canSubmitBuild,
  submittingBuild,
  activePollingJobId,
  validatingRemote,
  remoteError,
  remoteValidation,
  realArtifacts,
  selectedArtifactId,
  shapeTestText,
  runningShapeTest,
  shapeTestError,
  shapeTestResult,
  buildJobs,
  onSetShowAdvancedServer,
  onRefreshStatus,
  onSetFormatOtf,
  onSetFormatTtf,
  onSubmitBuild,
  onRunRemoteValidation,
  onSetSelectedArtifactId,
  onSetShapeTestText,
  onRunShapeTest,
}: RemoteFontEnginePanelProps) {
  const { tr } = useUiLocale();

  if (!shouldShowServerSection) {
    return (
      <div className="border border-[#3A3E47] bg-[#1B1E24] px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11px] text-[#8E95A2]">
          <Cloud className="w-3.5 h-3.5" />
          <span>{tr('External Font Engine (Optional)', 'محرك البناء الخارجي (اختياري)')}</span>
        </div>
        <button
          type="button"
          data-testid="toggle-advanced-server-mode"
          onClick={() => onSetShowAdvancedServer(!showAdvancedServer)}
          className="studio-btn h-6 px-2.5 text-[10px] cursor-pointer"
        >
          {tr('Advanced Server Mode', 'وضع الخادم المتقدم')}
        </button>
      </div>
    );
  }

  return (
    <section
      data-testid="external-font-engine-section"
      className="border border-[#434853] bg-[#1B1E24] divide-y divide-[#3A3E47]"
    >
      <div className="px-3.5 py-2.5 bg-[#2A2E37] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#DCE0E8]">
          <TerminalWindow className="w-4 h-4 text-[#8CC63F]" />
          <span>{tr('External Font Engine', 'محرك البناء الخارجي')}</span>
          <span className="text-[10px] font-mono text-[#8E95A2]">
            {isConnected
              ? tr('Connected', 'متصل')
              : isMockMode
                ? tr('Dry-run', 'تجريبي')
                : tr('Unconfigured', 'غير مهيأ')}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={checkingStatus}
            onClick={onRefreshStatus}
            className="studio-btn h-6 px-2 text-[10px] flex items-center gap-1 cursor-pointer"
          >
            <ArrowClockwise className={`w-3 h-3 ${checkingStatus ? 'animate-spin' : ''}`} />
            <span>{tr('Refresh', 'تحديث')}</span>
          </button>
          {!isEngineConfigured && (
            <button
              type="button"
              data-testid="toggle-advanced-server-mode"
              onClick={() => onSetShowAdvancedServer(false)}
              className="studio-btn h-6 px-2 text-[10px] cursor-pointer"
            >
              {tr('Hide', 'إخفاء')}
            </button>
          )}
        </div>
      </div>

      <div className="p-3.5 space-y-3 text-[11px]">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[#8E95A2]">
          <span>
            {tr('Required glyphs ready', 'المحارف الأساسية الجاهزة')}:{' '}
            <span dir="ltr" className="font-mono text-[#DCE0E8]">
              {requiredReady}/{requiredTotal}
            </span>
          </span>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 cursor-pointer text-[#DCE0E8]">
              <input
                type="checkbox"
                checked={formatOtf}
                onChange={(e) => onSetFormatOtf(e.target.checked)}
                className="accent-[#8CC63F]"
              />
              <span dir="ltr" className="font-mono">
                OTF
              </span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer text-[#DCE0E8]">
              <input
                type="checkbox"
                checked={formatTtf}
                onChange={(e) => onSetFormatTtf(e.target.checked)}
                className="accent-[#8CC63F]"
              />
              <span dir="ltr" className="font-mono">
                TTF
              </span>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canSubmitBuild}
            onClick={onSubmitBuild}
            className="studio-btn-elevated h-7 px-3 text-[11px] disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
          >
            <Play className="w-3 h-3" />
            <span>
              {submittingBuild || activePollingJobId
                ? tr('Building…', 'جارٍ البناء…')
                : tr('Run Remote Build', 'تشغيل البناء الخارجي')}
            </span>
          </button>

          <button
            type="button"
            disabled={!isEngineConfigured || validatingRemote}
            onClick={onRunRemoteValidation}
            className="studio-btn h-7 px-3 text-[11px] disabled:opacity-40 cursor-pointer"
          >
            {validatingRemote ? tr('Validating…', 'جارٍ الفحص…') : tr('Remote Validate', 'فحص الخادم')}
          </button>
        </div>

        {remoteError && (
          <div className="px-2.5 py-1.5 bg-[#2B1919] border border-[#7A3535] text-[#F08A8A]">
            {remoteError}
          </div>
        )}

        {remoteValidation && (
          <div className="px-2.5 py-1.5 bg-[#22252A] border border-[#3A3E47] text-[#DCE0E8]">
            {remoteValidation.checkedBy}: {remoteValidation.issues.length}{' '}
            {tr('finding(s)', 'ملاحظات')}
          </div>
        )}

        {realArtifacts.length > 0 && (
          <div className="pt-1 space-y-2 border-t border-[#313640]">
            <div className="flex items-center gap-2">
              <select
                value={selectedArtifactId}
                onChange={(e) => onSetSelectedArtifactId(e.target.value)}
                className="flex-1 h-7 px-2 bg-[#16181D] border border-[#434853] text-[11px] text-[#DCE0E8]"
              >
                {realArtifacts.map((art) => (
                  <option key={art.id} value={art.id}>
                    {art.filename}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!selectedArtifactId || runningShapeTest}
                onClick={onRunShapeTest}
                className="studio-btn h-7 px-2.5 text-[10px] disabled:opacity-40 cursor-pointer"
              >
                {runningShapeTest ? tr('Shaping…', 'جارٍ الاختبار…') : tr('Shape Test', 'اختبار الربط')}
              </button>
            </div>
            <input
              type="text"
              dir="rtl"
              value={shapeTestText}
              onChange={(e) => onSetShapeTestText(e.target.value)}
              className="w-full h-7 px-2 bg-[#16181D] border border-[#434853] text-[11px] text-[#DCE0E8]"
            />
            {shapeTestError && <p className="text-[#F08A8A]">{shapeTestError}</p>}
            {shapeTestResult && (
              <p dir="ltr" className="text-[10px] font-mono text-[#8CC63F]">
                {shapeTestResult.shaperVersion} · {shapeTestResult.glyphs.length} glyphs
              </p>
            )}
          </div>
        )}

        {buildJobs.length > 0 && (
          <div className="pt-1 space-y-1 border-t border-[#313640]">
            {buildJobs.slice(0, 3).map((job) => (
              <div
                key={job.id}
                className="flex items-center justify-between text-[10px] font-mono text-[#8E95A2]"
              >
                <span className="truncate">{job.id}</span>
                <span>{job.status}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
