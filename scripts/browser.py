"""Install playwright in Python and run playwright install chromium."""
import os,time,shutil
from playwright.sync_api import sync_playwright
from pathlib import Path
env=dict(l.split('=',1) for l in Path('.env').read_text().splitlines() if '=' in l)
url=os.getenv('BASE_URL','http://127.0.0.1:18080')
folio='desk-'+str(int(time.time()*1000))
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROME_PATH'),args=['--no-sandbox'])
 def desk(role,width):
  a=b.new_page(viewport={'width':width,'height':900})
  a.set_default_timeout(12000)
  a.goto(url+'/?folio='+folio+'#/lab')
  a.locator('select').select_option(role)
  a.locator('[type=password]').fill(env[role.upper()+'_PASSWORD'])
  click(a,'Sign in')
  a.get_by_text('Conservation desk').wait_for()
  return a
 def click(a,label):
  a.get_by_role('button',name=label,exact=True).click()
 def snap(a,title):
  assert a.evaluate('document.documentElement.scrollWidth<=innerWidth')
  a.screenshot(path='evidence/'+title+'.png',full_page=True)
 c=desk('curator',1366)
 click(c,'Open collection')
 click(c,'Use T4')
 c.get_by_text('Pending · T4').wait_for()
 print('PASS curator authorisation')
 e=desk('examiner',390)
 snap(e,'examiner')
 click(e,'Record yes')
 e.get_by_text('Transcript revision').wait_for()
 print('PASS examiner evidence')
 click(c,'Submit for review')
 c.get_by_text('Accepted · v4').wait_for()
 h=desk('historian',1366)
 click(h,'Publish finding')
 h.get_by_text('Accepted · v5').wait_for()
 h.get_by_text('Reconstructions',exact=True).first.click()
 h.get_by_text('Fragment workshop').wait_for()
 click(h,'Check draft')
 h.get_by_text('Admitted',exact=True).wait_for()
 snap(h,'desk')
 print('PASS historian publication and manual verification')
 b.close()
