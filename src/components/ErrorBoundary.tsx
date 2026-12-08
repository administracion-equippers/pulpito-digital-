import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Error inesperado en la aplicación.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B0D11] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#12161E] border border-white/10 rounded-2xl p-8 space-y-4">
            <h2 className="font-display text-2xl font-semibold text-[#D4AF37]">
              Se ha producido una interrupción
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Ocurrió un error al procesar esta operación. Puedes recargar la pantalla para continuar trabajando con tus datos guardados.
            </p>
            <pre className="text-xs font-mono-ui bg-[#0B0D11] border border-white/10 rounded-lg p-3 overflow-x-auto text-slate-400">
              {this.state.message}
            </pre>
            <button
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-lg bg-[#D4AF37] text-[#0B0D11] font-semibold text-sm hover:bg-[#E5C158] transition-colors"
            >
              Recargar aplicación
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
