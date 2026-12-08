import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    learnsets: 'src/learnsets.ts',
    teams: 'src/teams.ts',
    calc: 'src/calc.ts',
    battle: 'src/battle.ts',
  },
  format: ['esm', 'cjs'],
  dts: true,
  splitting: true,
  treeshake: true,
  sourcemap: false,
  clean: true,
  target: 'es2022',
  external: ['@pkmn/sim', '@smogon/calc'],
});
