import { Injectable } from '@nestjs/common';

type BreakerState = 'closed' | 'open' | 'half_open';

interface ProviderCircuit {
  state: BreakerState;
  failures: number;
  openedAt: number;
}

@Injectable()
export class CircuitBreakerRegistry {
  private readonly circuits = new Map<string, ProviderCircuit>();
  private readonly failureThreshold = 3;
  private readonly cooldownMs = 60_000;

  canExecute(providerKey: string): boolean {
    const circuit = this.circuits.get(providerKey);
    if (!circuit || circuit.state === 'closed') return true;

    if (circuit.state === 'open') {
      if (Date.now() - circuit.openedAt >= this.cooldownMs) {
        circuit.state = 'half_open';
        return true;
      }
      return false;
    }

    return true;
  }

  recordSuccess(providerKey: string): void {
    this.circuits.set(providerKey, {
      state: 'closed',
      failures: 0,
      openedAt: 0,
    });
  }

  recordFailure(providerKey: string): void {
    const current = this.circuits.get(providerKey) ?? {
      state: 'closed' as BreakerState,
      failures: 0,
      openedAt: 0,
    };
    const failures = current.failures + 1;
    if (failures >= this.failureThreshold) {
      this.circuits.set(providerKey, {
        state: 'open',
        failures,
        openedAt: Date.now(),
      });
    } else {
      this.circuits.set(providerKey, {
        state: 'closed',
        failures,
        openedAt: 0,
      });
    }
  }
}
