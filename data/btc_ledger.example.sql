-- EXAMPLE BTC ledger: invented trades at real daily closes, so the app runs out of the box (in USD, see config.example.json).
-- Put your own data/btc_ledger.sql next to this file (same layout); it is git-ignored and wins over this one.
-- The format: docs/LEDGER_FORMAT.md
DROP TABLE IF EXISTS btc_trades;
CREATE TABLE btc_trades (
  trade_date DATE NOT NULL,         -- YYYY-MM-DD
  side VARCHAR(16) NOT NULL,        -- buy | sell | income | unrecorded_buy | fee
  btc DECIMAL(16,8) NOT NULL,       -- signed: + in, - out
  price DECIMAL(18,2),              -- price per BTC in your currency (data/config.json), NULL for income / unrecorded_buy / fee
  total DECIMAL(18,2),              -- cost of a buy / proceeds of a sell, NULL like price
  exchange VARCHAR(32) NOT NULL,
  note VARCHAR(64) NOT NULL
);

INSERT INTO btc_trades (trade_date, side, btc, price, total, exchange, note) VALUES
('2019-11-03', 'income', 0.00250000, NULL, NULL, 'Coinbase', 'referral bonus'),
('2020-01-05', 'buy', 0.02717853, 7358.75, 200.00, 'Bitstamp', ''),
('2020-04-05', 'buy', 0.02952997, 6772.78, 200.00, 'Bitstamp', ''),
('2020-07-05', 'buy', 0.02205215, 9069.41, 200.00, 'Bitstamp', ''),
('2020-10-04', 'buy', 0.01875006, 10666.63, 200.00, 'Bitstamp', ''),
('2021-01-03', 'buy', 0.00606060, 33000.05, 200.00, 'Bitstamp', ''),
('2021-04-11', 'sell', -0.03000000, 60002.43, 1800.07, 'Bitstamp', 'took some profit'),
('2021-07-04', 'buy', 0.00566789, 35286.51, 200.00, 'Bitstamp', ''),
('2021-10-03', 'buy', 0.00414938, 48200.01, 200.00, 'Bitstamp', ''),
('2022-01-02', 'buy', 0.00634435, 47286.18, 300.00, 'Kraken', ''),
('2022-04-03', 'buy', 0.00646449, 46407.35, 300.00, 'Kraken', ''),
('2022-07-03', 'buy', 0.01553130, 19315.83, 300.00, 'Kraken', ''),
('2022-10-02', 'buy', 0.01574241, 19056.80, 300.00, 'Kraken', ''),
('2023-01-08', 'buy', 0.01751535, 17127.83, 300.00, 'Kraken', ''),
('2023-04-02', 'buy', 0.01064892, 28171.87, 300.00, 'Kraken', ''),
('2023-06-15', 'unrecorded_buy', 0.00400000, NULL, NULL, 'Kraken', 'old wallet found, cost unknown'),
('2023-07-02', 'buy', 0.00979847, 30617.03, 300.00, 'Kraken', ''),
('2023-10-01', 'buy', 0.01071713, 27992.57, 300.00, 'Kraken', ''),
('2024-01-07', 'buy', 0.00910560, 43929.02, 400.00, 'Coinbase', ''),
('2024-02-10', 'fee', -0.00002500, NULL, NULL, 'Coinbase', 'withdrawal to own wallet'),
('2024-04-07', 'buy', 0.00576698, 69360.39, 400.00, 'Coinbase', ''),
('2024-07-07', 'buy', 0.00716104, 55857.81, 400.00, 'Coinbase', ''),
('2024-10-06', 'buy', 0.00636741, 62819.91, 400.00, 'Coinbase', ''),
('2025-01-05', 'buy', 0.00406654, 98363.61, 400.00, 'Coinbase', ''),
('2025-03-10', 'sell', -0.01500000, 78595.86, 1178.94, 'Coinbase', 'paid for a holiday'),
('2025-04-06', 'buy', 0.00510009, 78430.00, 400.00, 'Coinbase', ''),
('2025-07-06', 'buy', 0.00366287, 109203.84, 400.00, 'Coinbase', ''),
('2025-10-05', 'buy', 0.00323933, 123482.31, 400.00, 'Coinbase', '');

-- Totals per side, and BTC held
SELECT side, COUNT(*) AS rows_, SUM(btc) AS btc, SUM(total) AS total FROM btc_trades GROUP BY side;
SELECT SUM(btc) AS held_btc FROM btc_trades;
