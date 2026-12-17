export {};

declare global {
  interface Window {
    SapiLab?: {
      DISCLAIMER: string;
      create(): {
        preset(nombre: string): void;
        step(): void;
        getState(): {
          step: number;
          maxSteps: number;
          cells: { id: string; state: "inactiva" | "origen" | "expuesta" }[];
        };
        destroy(): void;
      };
    };
  }
}
