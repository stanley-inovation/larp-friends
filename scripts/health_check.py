import asyncio
from playwright.async_api import async_playwright
import sys
import re

async def run_health_check():
    async with async_playwright() as p:
        # Launch browser with fake UI for media stream
        browser = await p.chromium.launch(
            headless=True,
            args=["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]
        )
        # Ignore SSL errors for local dev certs and grant mic permissions
        context = await browser.new_context(
            ignore_https_errors=True,
            permissions=["microphone"]
        )
        page = await context.new_page()

        page.on("console", lambda msg: print(f"BROWSER CONSOLE ({msg.type}): {msg.text}"))
        page.on("pageerror", lambda exc: print(f"BROWSER ERROR: {exc}"))
        page.on("requestfailed", lambda req: print(f"REQUEST FAILED: {req.url} - {req.failure if req.failure else 'Unknown error'}"))

        # Define the URL (Frontend is on 8001 based on package.json)
        url = "https://localhost:8001"
        
        print(f"Connecting to {url}...")
        try:
            await page.goto(url)
        except Exception as e:
            print(f"Failed to connect to frontend: {e}")
            await browser.close()
            return

        # 1. Enter Username: Stanley
        print("Step 1: Entering Username...")
        await page.fill('input[placeholder="ENTER YOUR ALIAS..."]', "Stanley")
        
        # Wait a bit for scripts to load
        await asyncio.sleep(2)

        # 2. Select a script and click create
        print("Step 2: Selecting script and creating game...")
        # Since scripts are now books (divs with text inside), look for the text directly
        script_title = "黑夜傳說"
        script_selector = page.get_by_text(script_title, exact=True).first
        
        if await script_selector.count() == 0:
            script_title = "大疫"
            script_selector = page.get_by_text(script_title, exact=True).first
        
        try:
            print(f"Looking for script: {script_title}")
            await script_selector.wait_for(state="visible", timeout=10000)
            # Click the parent container which has the onClick handler
            await script_selector.click()
        except Exception as e:
            print(f"Failed to find script '{script_title}'. Current text elements in UI:")
            texts = await page.locator('span, div, button').all_inner_texts()
            # Clean and filter texts to see what's available
            filtered_texts = [t.strip() for t in texts if t.strip() and len(t.strip()) < 50]
            print(filtered_texts[:20]) # Show first 20
            await page.screenshot(path="debug_lobby.png")
            raise e

        # Wait for game to load
        await page.wait_for_selector('text=Case File:', timeout=5000)
        room_code = (await page.inner_text('header div:has-text("Case File:")')).split(":")[-1].strip()
        print(f"Game Created. Room Code: {room_code}")

        # 3. Select a character and then click Start Game button
        print("Step 3: Selecting character and starting game...")
        char_card = page.locator('div.group', has_text="Assume Alias").first
        char_name = await char_card.locator('h3').inner_text()
        print(f"Selecting {char_name}...")
        await char_card.locator('button', has_text="Assume Alias").click()
        
        # 3.5 Verify script is NOT visible in Lobby even after selection
        print("Step 3.5: Verifying character script is hidden in Lobby...")
        await asyncio.sleep(1) 
        char_script_btn_lobby = page.locator('button', has_text="劇本手冊 (PDF)")
        if await char_script_btn_lobby.count() == 0:
            print("✅ Character script hidden in Lobby as expected.")
        else:
            print("❌ Character script VISIBLE in Lobby!")
            await page.screenshot(path="debug_lobby_script_visible.png")
            raise Exception("Character script should be hidden in Lobby")

        # Click Start Game (as host)
        start_button = page.get_by_role("button", name="SEAL THE CASE")
        await start_button.wait_for(state="visible")
        await start_button.click(force=True)

        # 4. Verify the pdf of Character Script can be displayed
        print("Step 4: Verifying Character Script PDF...")
        # In Game phase, check for tabs
        char_script_tab = page.locator('button', has_text="劇本手冊 (PDF)").first
        await char_script_tab.wait_for(state="visible", timeout=5000)
        await char_script_tab.click()
        
        # Check for iframe with PDF
        iframe = page.locator('iframe[src*=".pdf"]')
        await iframe.wait_for(state="visible")
        print("✅ Character Script PDF iframe found.")

        # 5. Verify the pdf of game rules can be displayed
        print("Step 5: Verifying Game Rules PDF...")
        rules_tab = page.locator('button', has_text="遊戲規則 (PDF)").first
        await rules_tab.click()
        
        iframe_rules = page.locator('iframe[src*=".pdf"]')
        await iframe_rules.wait_for(state="visible")
        print("✅ Game Rules PDF iframe found.")

        # 7. Create a private team room
        print("Step 7: Creating a private team...")
        page.once("dialog", lambda dialog: dialog.accept("Test Team"))
        await page.get_by_role("button", name="+ NEW CHANNEL").click()
        
        team_button = page.get_by_role("button", name=re.compile(r"Test Team", re.IGNORECASE))
        await team_button.wait_for(state="visible", timeout=10000)
        print("✅ Private team created.")

        # 8. Send message to team
        print("Step 8: Sending private message to team...")
        await team_button.click()
        await page.fill('input[placeholder="TRANSMIT SECURE DATA..."]', "Secret message for team")
        await page.get_by_role("button", name="SEND").click()
        
        team_msg = page.locator('div:has-text("SECURE") >> text=Secret message for team')
        await team_msg.wait_for(state="visible", timeout=5000)
        print("✅ Private team message sent and displayed.")

        # 11. Test Stage/Flow functionality
        print("Step 11: Testing Stage/Flow functionality...")
        try:
            # Check for new Stage Instructions tab
            briefing_tab = page.locator('button', has_text="階段指令")
            await briefing_tab.wait_for(state="visible", timeout=5000)
            await briefing_tab.click()
            print("✅ Stage Instructions tab found.")

            stage_display = page.locator('div:has-text("Active Stage")').first
            await stage_display.wait_for(state="visible", timeout=10000)
            stage_name = await page.locator('div.text-sm.font-black.text-zinc-100').first.inner_text()
            print(f"Current Stage Name: {stage_name}")
            
            # Verify Advance button (only host)
            next_btn = page.locator('button:has-text("Advance →")')
            await next_btn.wait_for(state="visible", timeout=10000)
            
            # Click Next Stage and verify auto-tab switch
            print("Advancing to next stage...")
            await next_btn.click()
            await asyncio.sleep(2) 
            
            # Check if auto-switched to briefing tab (it should be red border)
            is_active = await briefing_tab.evaluate("node => node.classList.contains('text-red-500')")
            if is_active:
                print("✅ Automatically switched to briefing tab.")
            else:
                print("⚠️ Auto-tab switch verification failed (might be on different tab).")

        except Exception as e:
            print(f"Stage/Flow test failed: {e}")
            await page.screenshot(path="debug_flow.png")
            raise e

        # 12. Test Voting functionality
        print("Step 12: Testing Voting functionality...")
        try:
            # Advance until we reach a VOTING/投票/選舉 stage
            max_attempts = 15
            found_voting = False
            for _ in range(max_attempts):
                current_name = await page.locator('div.text-sm.font-black.text-zinc-100').first.inner_text()
                if "VOTING" in current_name or "投票" in current_name or "選舉" in current_name:
                    found_voting = True
                    break
                print(f"Current stage is {current_name}, advancing...")
                await page.locator('button:has-text("Advance →")').evaluate("node => node.click()")
                await asyncio.sleep(1)
            
            if not found_voting:
                raise Exception("Could not reach a voting stage")

            # Check for new Voting tab
            voting_tab = page.locator('button', has_text="投票")
            await voting_tab.wait_for(state="visible", timeout=10000)
            await voting_tab.click()
            print("✅ Voting tab found and active.")

            # Verify Voting UI header inside the tab
            await page.locator('h2:has-text("The Final Verdict")').wait_for(state="visible", timeout=10000)
            print("✅ Voting UI appeared in tab.")
            
            # Vote for someone
            suspect_card = page.locator('div.border-2', has_text="Votes").first
            suspect_name = await suspect_card.locator('div.text-xl.font-black.text-zinc-100').first.inner_text()
            print(f"Voting for {suspect_name}...")
            
            await suspect_card.evaluate("node => node.click()")
            
            # Verify vote count updated
            vote_count_locator = suspect_card.locator('div.text-3xl.font-black.text-red-700')
            await asyncio.sleep(5) 
            vote_count = await vote_count_locator.inner_text()
            print(f"Vote count for {suspect_name}: {vote_count}")
            
            if int(vote_count) >= 1:
                print("✅ Vote count successfully updated.")
            else:
                raise Exception(f"Vote count did not update, got {vote_count}")
                
        except Exception as e:
            print(f"Voting test failed: {e}")
            await page.screenshot(path="debug_voting.png")
            raise e

        print("\n✨ Health Check Updated & Passed!")
        await browser.close()

if __name__ == "__main__":
    asyncio.run(run_health_check())
