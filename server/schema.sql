-- 피싱 시뮬레이터 계정 DB (아이디와 게임 기록만 보관. 이메일·실명·비밀번호 원문은 저장하지 않음)
CREATE TABLE IF NOT EXISTS users(
  uid INTEGER PRIMARY KEY AUTOINCREMENT,
  idkey TEXT NOT NULL UNIQUE,      -- 소문자로 바꾼 아이디 (중복 확인용)
  name TEXT NOT NULL,              -- 화면에 보이는 아이디
  salt TEXT NOT NULL,
  hash TEXT NOT NULL,
  save TEXT,                       -- 게임 기록(JSON)
  rev INTEGER NOT NULL DEFAULT 0,  -- 저장할 때마다 1씩 증가 (다른 기기의 기록을 덮어쓰지 않도록)
  sid TEXT,                        -- 마지막으로 저장한 게임 화면
  created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions(
  token TEXT PRIMARY KEY,          -- 로그인 토큰의 SHA-256 (원본은 저장하지 않음)
  uid INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_uid ON sessions(uid);
CREATE TABLE IF NOT EXISTS tries(k TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL); -- 무차별 대입 막기
