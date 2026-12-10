
contact = {
    "name": "Jenna",
    "phone": "508-995-0615",
    "email": "jenna@gmail.com"
}

#adding age to dictionary
contact["age"] = 45
print(contact)

#changing name
contact["name"] = "Jenna Maria"
print(contact)

#adding city to dictionary
contact["city"] = "Boston"
print(contact)

#asking user pets
pet = input("What pet do you have? ")
contact["pet"] = pet

#printing the dictionary (ugly)
print(contact)

#asking eye color
contact["eye"] = input("What is your eye color? ")
print(contact)

#how to read dictionary
for key, value in contact.items():
    print(f"{key}: {value}")


mycontacts = []
cont = 0

while cont <= 2:
    contact = {
        "name": input("What is your name? "),
        "age": input("How old are you? "),
        "email": input("What is your email? "),
        "city": input("What city do you live in? ")
    }
    #adding contact to the list
    mycontacts.append(contact)
    cont += 1

#Loop to read all dictionaries in the list
for contact in mycontacts:
    #loop to read all the keys and values in the contact dictionary
    for key, value in contact.items():
        print(f'{key}: {value}')
    print(f"{contact['name']} lives in {contact['city']}")
