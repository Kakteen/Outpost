import { createRoot } from 'react-dom/client';
import App from './App';
import './ui/styles.css';

const root = document.getElementById('root')!;
createRoot(root).render(<App />);