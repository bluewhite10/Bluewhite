import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Ocorreu um erro inesperado na aplicação.',
    };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-8 space-y-4">
            <h2 className="text-2xl font-bold text-slate-900">
              Algo precisa da sua atenção
            </h2>
            <p className="text-base text-slate-600 leading-relaxed">
              Não foi possível concluir a operação atual. Pode recarregar a página para continuar os seus estudos na BLUEWHITE School.
            </p>
            <p className="text-xs font-mono text-slate-500 bg-slate-50 p-3 rounded-lg border border-slate-200 break-words">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-6 py-3 bg-[#0047AB] text-white font-semibold rounded-lg hover:bg-[#003580] transition-colors cursor-pointer"
            >
              Recarregar Plataforma
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
