                                                        

                          
                                                             
              
               
                           
                              
                                                                    
           
                 
                    
                    
                                      
                             
                    
                  
                    
                 
    
                                                                            
                            
                                                                                
 

/** What went wrong. The code is the server's own, or "offline" when it couldn't be reached. */
export class Failure extends Error {
           code        ;
           serverTime                    ;
  constructor(code        , serverTime         ) {
    super(code);
    this.code = code;
    this.serverTime = serverTime;
  }
}

/** The session is in a cookie that scripts can't read. The header tells the server to look there. */
export async function call            (method        , path        , body         , seconds = 20)             {
  let response          ;
  let answer                                         ;
  try {
    response = await fetch(path, {
      method,
      headers: { "x-prep4me-desk": "1", ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(seconds * 1000),
    });
    answer = (await response.json())                 ;
  } catch {
    throw new Failure("offline");
  }
  if (!response.ok) throw new Failure(answer.error ?? "server_error", answer.serverTime);
  return answer     ;
}

/** One of the reference guides or its pictures. The server hands them out only with the subscription. */
export async function libraryFile(name        )                    {
  let response          ;
  try {
    response = await fetch(`/v1/library/${name}`, { headers: { "x-prep4me-desk": "1" }, signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new Failure("offline");
  }
  if (!response.ok) throw new Failure(((await response.json().catch(() => ({})))                      ).error ?? "server_error");
  return response;
}

                                              
const overTheNetwork       = (body) => call        ("POST", "/v1/sync", body);

/** Sends what is queued and takes in what is new, until both are done. */
export async function syncNow(home           , send       = overTheNetwork)                {
  let recovered = 0;
  for (;;) {
    const push = home.nextPush();
    try {
      const answer = await send(push);
      home.receive(push, answer);
      if (!answer.more && !home.unsent) return;
    } catch (e) {
      if (!(e instanceof Failure) || (recovered += 1) > 3) throw e;
      if (e.code === "clock_ahead" && e.serverTime) home.correctClock(e.serverTime);
      else if (e.code === "resync_needed") home.startOver();
      // Someone turned sharing off while a change was waiting here.
      else if (e.code === "contacts_off") home.drop("contacts");
      else if (e.code === "medications_off") home.drop("medications");
      else if (e.code !== "try_again") throw e;
    }
  }
}

const MESSAGES                         = {
  offline: "Can't reach Prep4Me. Check your connection and try again.",
  email_invalid: "That isn't an email address.",
  email_unavailable: "Prep4Me can't send email right now. Try again later.",
  too_many_codes: "Too many codes were asked for. Try again in an hour.",
  code_wrong: "That code isn't right, or it has run out. Check it, or ask for a new one.",
  invite_invalid: "That invitation isn't right, or it has been used or has run out.",
  already_in_household: "This account is already in a household.",
  owner_only: "Only the household's owner can do that.",
  subscription_needed: "This needs the subscription.",
  already_subscribed: "This household already has a subscription.",
  store_unavailable: "The payment service can't be reached, so nothing was changed. Try again in a few minutes.",
  check_unavailable: "The check can't be reached right now, so it wasn't counted. Try again later.",
  check_declined: "Claude declined to check this list. Look at the words in it and try again.",
  no_checks_left: "This household has used its checks for this month. There are more on the first of next month.",
  list_too_long: "The list is too long to check in one go.",
  slow_down: "Too many tries. Wait a minute and try again.",
};

export function explain(e         )         {
  return (e instanceof Failure && MESSAGES[e.code]) || "Something went wrong on Prep4Me's side. Try again in a minute.";
}
