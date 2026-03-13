// Pruebas básicas para verificar que los componentes de autenticación funcionen

import { render, screen } from '@testing-library/react';
import { AuthProvider } from '@/contexts/AuthContext';

// Mock del router
jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: jest.fn(),
  }),
}));

describe('Auth Components', () => {
  describe('AuthProvider', () => {
    it('debería renderizar children sin errores', () => {
      render(
        <AuthProvider>
          <div>Test Children</div>
        </AuthProvider>
      );
      expect(screen.getByText('Test Children')).toBeInTheDocument();
    });

    it('debería proporcionar contexto de autenticación', () => {
      const { useAuth } = require('@/contexts/AuthContext');

      const TestComponent = () => {
        const auth = useAuth();
        return <div>{auth.isLoading ? 'Loading...' : 'Loaded'}</div>;
      };

      render(
        <AuthProvider>
          <TestComponent />
        </AuthProvider>
      );
    });
  });

  // Agrega más pruebas según sea necesario
});
