-- EXAMPLE altcoin ledger: invented trades at real daily closes (in USD, see config.example.json). Optional.
-- Put your own data/altcoin_ledger.sql next to this file (same layout); it is git-ignored and wins over this one.
-- The format: docs/LEDGER_FORMAT.md
DROP TABLE IF EXISTS altcoin_trades;
CREATE TABLE altcoin_trades (
  trade_date DATE NOT NULL,        -- YYYY-MM-DD
  asset VARCHAR(16) NOT NULL,      -- coin symbol, e.g. ETH; must be in the app's coin list or data/coins.json
  side VARCHAR(16) NOT NULL,       -- buy | sell | income | unrecorded_buy | fee
  amount DECIMAL(24,8) NOT NULL,   -- signed: + in, - out
  price DECIMAL(24,8),             -- price per coin in your currency, NULL for income / unrecorded_buy / fee
  total DECIMAL(18,2),             -- cost (buy) / proceeds (sell)
  exchange VARCHAR(32) NOT NULL,
  note VARCHAR(64) NOT NULL
);

INSERT INTO altcoin_trades (trade_date, asset, side, amount, price, total, exchange, note) VALUES
('2020-07-12', 'ETH', 'buy', 0.720788, 242.79, 175.00, 'Bitstamp', ''),
('2020-11-15', 'ETH', 'buy', 0.390555, 448.08, 175.00, 'Bitstamp', ''),
('2021-01-17', 'ADA', 'buy', 393.907563, 0.3808, 150.00, 'Binance', ''),
('2021-02-21', 'LINK', 'buy', 4.400117, 34.09, 150.00, 'Binance', ''),
('2021-03-01', 'LINK', 'income', 1.250000, NULL, NULL, 'Binance', 'staking reward'),
('2021-05-09', 'ETH', 'sell', -0.500000, 3923.95, 1961.97, 'Bitstamp', ''),
('2021-09-05', 'ADA', 'buy', 32.646048, 2.9100, 95.00, 'Binance', ''),
('2022-06-19', 'ETH', 'buy', 0.110764, 1128.53, 125.00, 'Bitstamp', ''),
('2023-03-12', 'SOL', 'buy', 3.217822, 20.20, 65.00, 'Binance', '');

-- Balance per asset
SELECT asset, SUM(amount) AS held FROM altcoin_trades GROUP BY asset;
