
#boarding.py
#this program checks if a passenger is ready to board a plane based on their identification and boarding pass status.
#you can board if you have a Real ID or a passport, and you also have a boarding pass.

has_real_id = input("Do you have a Real ID card? ") == "yes"
has_passport = input("Do you have a passport? ") == "yes"
has_boarding_pass = input("Do you have a boarding pass? ") == "yes"

#conditional statements to check if the passenger is ready to board
#if had id or passport and boarding pass, they are ready to board
if (has_real_id or has_passport) and has_boarding_pass:
    print("You are ready to board the plane!")
    print("Boarding Approved!")
#if they have a boarding pass but no valid ID, they cannot board
elif not (has_real_id or has_passport) and has_boarding_pass:
    print("You have a boarding pass, but need valid identification.")
    print("Boarding Denied!")
#if they have valid ID but no boarding pass, they cannot board
else:
    print("You are not ready to board the plane.")
    print("Boarding Denied!")