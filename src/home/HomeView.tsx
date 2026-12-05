import { MotionConfig } from 'motion/react';
import type { Position } from '../lib/portfolio';
import type { Theme } from '../lib/theme';
import type { Network } from '../lib/mempool';
import type { PriceNow } from '../components/sections';
import { PortfolioHero } from './Hero';
import { NetworkSection } from './Network';
import './home.css';

/**
 * The Home tab: its own backdrop and a readability veil (the WebGL scene behind them is the app's background,
 * see Backdrop), the portfolio, then the live Bitcoin network. The network socket runs only while the tab is shown.
 */
export function HomeView({ btc, alts, priceNow, theme, active, net }: {
  btc: Position; alts: Position[]; priceNow: PriceNow; theme: Theme; active: boolean; net: Network;
}) {
  return (
    <MotionConfig reducedMotion="user">
      <div className="home-view" data-mode={theme}>
        <div className="hv-backdrop" aria-hidden="true" />
        <div className="hv-veil" aria-hidden="true" />
        <PortfolioHero btc={btc} alts={alts} priceNow={priceNow} active={active} />
        <NetworkSection net={net} btcFiat={priceNow('BTC')} />
      </div>
    </MotionConfig>
  );
}
