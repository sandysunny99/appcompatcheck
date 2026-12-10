import { createContext, useContext } from 'react';
import type { DataSource } from '../adapters/source';

export const DataSourceContext = createContext<DataSource | null>(null);

export function useSource(): DataSource {
  const source = useContext(DataSourceContext);
  if (!source) throw new Error('DataSource is not provided');
  return source;
}
